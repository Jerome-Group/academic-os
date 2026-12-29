import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  type FileHandle,
  lstat,
  mkdtemp,
  open,
  realpath,
  rm,
  unlink,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { sha256 } from "../checksum.js";
import { independentFile, readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  compileNativeRename,
  type FileIdentity,
  identity,
  runNativeRename,
} from "../native-rename.js";

export type Publisher = () => Promise<string>;

export async function withPublisher<T>(
  directory: string,
  work: (publisher: Publisher) => Promise<T>,
) {
  let runtime: string | undefined;
  let compiled: Promise<string> | undefined;
  const compile = async () => {
    runtime = await mkdtemp(join(directory, "curation-"));
    return compileNativeRename(runtime);
  };
  try {
    return await work(() => (compiled ??= compile()));
  } finally {
    await compiled?.catch(() => {});
    if (runtime) await rm(runtime, { recursive: true, force: true });
  }
}

async function ordinary(path: string) {
  return identity(await independentFile(path));
}

async function move(
  publisher: Publisher,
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
    const root = identity(await directory.stat({ bigint: true }));
    const binary = await publisher();
    const result = await runNativeRename({
      binary,
      source: basename(source),
      target: basename(target),
      rootFd: directory.fd,
      root,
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
  publisher: Publisher,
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
    await move(publisher, path, target, info, null);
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

function swapPath(path: string) {
  return join(dirname(path), `.swap-${sha256(basename(path))}`);
}

function conflict(path: string) {
  return new Error(
    `Concurrent edit or incomplete exchange. Preserve ${basename(path)} and ${basename(swapPath(path))} and retry the recorded operation.`,
  );
}

export async function requireNoPendingExchange(path: string) {
  if (await optionalLstat(swapPath(path))) throw conflict(path);
}

export async function finishExchange(
  path: string,
  after: string,
  owns: (old: string) => boolean,
  preview: boolean,
  exchanged?: FileIdentity,
) {
  const capture = swapPath(path);
  if (!exchanged && !(await optionalLstat(capture))) return false;
  const old = await ordinary(capture);
  if (
    (exchanged && (old.dev !== exchanged.dev || old.ino !== exchanged.ino)) ||
    !owns(await readNoFollow(capture, 64 * 1024 * 1024)) ||
    (await readNoFollow(path)) !== after
  )
    throw conflict(path);
  if (!preview) await unlink(capture);
  return true;
}

export async function replaceText(
  publisher: Publisher,
  path: string,
  before: string,
  after: string,
) {
  const capture = swapPath(path);
  const original = await ordinary(path);
  const current = await readNoFollow(path);
  const pending = await optionalLstat(capture);
  if (!pending && current === after) return;
  if (current === before) {
    if (!pending)
      await stageExclusive(
        publisher,
        capture,
        (file) => file.writeFile(after, "utf8"),
        async (temp) => {
          if ((await readNoFollow(temp)) !== after) throw conflict(path);
        },
      );
    const staged = await ordinary(capture);
    if (
      (await readNoFollow(path)) !== before ||
      (await readNoFollow(capture)) !== after
    )
      throw conflict(path);
    await move(publisher, capture, path, staged, original);
  } else if (current !== after || !pending) throw conflict(path);
  await finishExchange(
    path,
    after,
    (old) => old === before,
    false,
    current === before ? original : undefined,
  );
}

export async function saveNew(publish: Publisher, path: string, body: string) {
  if (!(await optionalLstat(path)))
    await stageExclusive(
      publish,
      path,
      (h) => h.writeFile(body),
      async (staged) => {
        if ((await readNoFollow(staged, 32 * 1024 * 1024)) !== body)
          throw new Error("Incomplete registration evidence.");
      },
    );
  if ((await readNoFollow(path, 32 * 1024 * 1024)) !== body)
    throw new Error("Registration evidence differs.");
}
