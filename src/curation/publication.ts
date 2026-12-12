import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdtemp,
  open,
  realpath,
  rm,
  unlink,
  type FileHandle,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { sha256 } from "../checksum.js";
import { readNoFollow, independentFile } from "../mounted/read-safe-file.js";
import {
  compileNativeRename,
  identity,
  runNativeRename,
  type FileIdentity,
} from "../native-rename.js";
import { optionalLstat } from "../mounted/seed-file.js";

export async function withPublisher<T>(
  directory: string,
  work: (binary: string) => Promise<T>,
) {
  const runtime = await mkdtemp(join(directory, "curation-"));
  try {
    return await work(await compileNativeRename(runtime));
  } finally {
    await rm(runtime, { recursive: true, force: true });
  }
}

async function ordinary(path: string) {
  return identity(await independentFile(path));
}

async function move(
  binary: string,
  source: string,
  target: string,
  sourceIdentity: FileIdentity,
  targetIdentity: FileIdentity | null,
) {
  const parent = dirname(target);
  if (dirname(source) !== parent || (await realpath(parent)) !== parent)
    throw new Error("Use an ordinary academic folder.");
  const directory = await open(
    parent,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    const result = await runNativeRename({
      binary,
      source: basename(source),
      target: basename(target),
      rootFd: directory.fd,
      root: identity(await directory.stat({ bigint: true })),
      operation: targetIdentity ? "exchange" : "exclusive",
      sourceIdentity,
      targetIdentity,
    });
    if (result.kind !== "moved")
      throw new Error(
        "Could not confirm academic publication. Inspect the destination and retry the same decision.",
      );
  } finally {
    await directory.close();
  }
}

export async function stageExclusive(
  binary: string,
  target: string,
  write: (file: FileHandle) => Promise<void>,
  verify: (path: string) => Promise<void>,
) {
  const parent = dirname(target);
  if ((await realpath(parent)) !== parent)
    throw new Error("Use an ordinary academic folder.");
  const path = join(parent, `.curation-${randomUUID()}.tmp`);
  const file = await open(path, "wx", 0o600);
  try {
    await write(file);
    await file.sync();
    await verify(path);
    const info = identity(await file.stat({ bigint: true }));
    await move(binary, path, target, info, null);
  } finally {
    const info = await file.stat({ bigint: true });
    await file.close();
    const remaining = await lstat(path, { bigint: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
    if (remaining && remaining.ino === info.ino && remaining.dev === info.dev)
      await unlink(path);
  }
}

export async function replaceText(
  binary: string,
  path: string,
  before: string,
  after: string,
) {
  const capture = join(dirname(path), `.swap-${sha256(basename(path))}`);
  const conflict = () =>
    new Error(
      `Concurrent edit or incomplete exchange. Preserve ${basename(path)} and ${basename(capture)} and retry the recorded operation.`,
    );
  const original = await ordinary(path);
  const current = await readNoFollow(path);
  const pending = await optionalLstat(capture);
  if (!pending && current === after) return;
  if (current === before) {
    if (!pending)
      await stageExclusive(
        binary,
        capture,
        (file) => file.writeFile(after, "utf8"),
        async (temp) => {
          if ((await readNoFollow(temp)) !== after) throw conflict();
        },
      );
    const staged = await ordinary(capture);
    if (
      (await readNoFollow(path)) !== before ||
      (await readNoFollow(capture)) !== after
    )
      throw conflict();
    await move(binary, capture, path, staged, original);
  } else if (current !== after || !pending) throw conflict();
  const old = await ordinary(capture);
  if (
    (current === before &&
      (old.dev !== original.dev || old.ino !== original.ino)) ||
    (await readNoFollow(capture)) !== before ||
    (await readNoFollow(path)) !== after
  )
    throw conflict();
  await unlink(capture);
}
