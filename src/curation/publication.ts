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
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import {
  compileNativeRename,
  identity,
  runNativeRename,
  type FileIdentity,
} from "../native-rename.js";
import { optionalLstat } from "../mounted/seed-file.js";

const exchangePath = (register: string) =>
  join(dirname(register), ".curation-exchange");
const conflict = () =>
  new Error(
    "Curation Register changed. Retain both files and inspect .curation-exchange before retrying.",
  );

export async function assertSettled(register: string) {
  if (await optionalLstat(exchangePath(register)))
    throw new Error(
      "Curation publication interrupted. Retry the same decision and inspect .curation-exchange on conflict.",
    );
}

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
  const info = await lstat(path, { bigint: true });
  if (!info.isFile() || info.nlink !== 1n)
    throw new Error(
      "An academic copy or register must be an independent regular file.",
    );
  return identity(info);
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

async function clearCapture(
  register: string,
  before: string,
  after: string,
  expected: FileIdentity,
) {
  const path = exchangePath(register);
  const old = await ordinary(path);
  if (
    old.ino !== expected.ino ||
    old.dev !== expected.dev ||
    (await readNoFollow(path)) !== before ||
    (await readNoFollow(register)) !== after
  )
    throw conflict();
  await unlink(path);
}

function appendedRow(before: string, after: string) {
  const prefix = before && !before.endsWith("\n") ? `${before}\n` : before;
  const extra = after.slice(prefix.length);
  if (!after.startsWith(prefix) || !/^[^\n]+\n$/u.test(extra)) throw conflict();
  return JSON.parse(extra);
}

export async function finishPrior(
  register: string,
  current: string,
  input: {
    edition: string;
    evidence: string;
    decision: string;
    destination?: string | undefined;
  },
) {
  const pending = exchangePath(register);
  if (!(await optionalLstat(pending))) return false;
  await ordinary(register);
  const id = await ordinary(pending);
  const before = await readNoFollow(pending);
  moduleDecisions(before);
  const row = appendedRow(before, current);
  if (
    row.source_id !== `ntulearn:edition:${input.edition}` ||
    row.decision !== input.decision ||
    row.evidence !== input.evidence ||
    row.destination !== input.destination
  )
    throw conflict();
  await clearCapture(register, before, current, id);
  return true;
}

export async function appendIfUnchanged(
  binary: string,
  register: string,
  before: string,
  event: string,
  place: () => Promise<void>,
  confirm: () => Promise<void>,
) {
  const pending = exchangePath(register);
  const original = await ordinary(register);
  let after = `${before}${before && !before.endsWith("\n") ? "\n" : ""}${event}\n`;
  moduleDecisions(after);
  const prepared = await optionalLstat(pending);
  if (prepared) {
    const staged = await readNoFollow(pending);
    moduleDecisions(staged);
    const row = appendedRow(before, staged);
    const desired = JSON.parse(event);
    for (const field of ["source_id", "decision", "evidence", "destination"])
      if (row[field] !== desired[field]) throw conflict();
    after = staged;
  }
  await place();
  if (!prepared) {
    await stageExclusive(
      binary,
      pending,
      (file) => file.writeFile(after, "utf8"),
      async (path) => {
        if ((await readNoFollow(path)) !== after)
          throw new Error("Incomplete decision. Original register retained.");
      },
    );
  }
  const expected = await ordinary(pending);
  try {
    await confirm();
    if (
      (await readNoFollow(register)) !== before ||
      (await readNoFollow(pending)) !== after
    )
      throw conflict();
  } catch (error) {
    if (!prepared) await clearCapture(register, after, before, expected);
    throw error;
  }
  await move(binary, pending, register, expected, original);
  await clearCapture(register, before, after, original);
}
