import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  realpath,
  rm,
  unlink,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";

import { sha256 } from "../checksum.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import {
  type FileIdentity,
  compileNativeRename,
  identity,
  runNativeRename,
} from "../native-rename.js";
import { OperationalError } from "../operational-error.js";

const held = () =>
  failure(
    "Another Task-register write is active or interrupted. Inspect its recovery lock before retrying.",
  );
function recoveryLock(stateRoot: string, path: string) {
  return join(stateRoot, "task-register-backups", `${sha256(path)}.lock`);
}

export async function assertNoRegisterHold(
  stateRoot: string,
  root: string,
  registerPath: string,
) {
  const lock = recoveryLock(
    stateRoot,
    resolve(await realpath(root), registerPath),
  );
  try {
    await lstat(lock);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return;
    throw error;
  }
  throw held();
}

export function recoverableRegisterFile(input: {
  targetRoot: string;
  registerPath: string;
  stateRoot: string;
}): {
  read(): Promise<string | undefined>;
  replace(
    original: string | undefined,
    contents: string,
    assertAuthority?: () => Promise<void>,
  ): Promise<void>;
} {
  const path = join(input.targetRoot, input.registerPath);
  const backupRoot = join(input.stateRoot, "task-register-backups");
  const read = async (): Promise<string | undefined> => {
    if (!(await assertOrdinaryPath(input.targetRoot, input.registerPath)))
      return undefined;
    try {
      await ensureMaterialized(path, "entry");
      const handle = await open(
        path,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        if (!(await handle.stat()).isFile())
          throw failure("The Task register is not a regular file.");
        const bytes = await handle.readFile();
        try {
          return new TextDecoder("utf-8", {
            fatal: true,
            ignoreBOM: true,
          }).decode(bytes);
        } catch {
          throw failure(
            "The Task register is not valid UTF-8; original bytes retained.",
          );
        }
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (hasCode(error, "ENOENT")) return undefined;
      throw error;
    }
  };
  const requireClear = () =>
    assertNoRegisterHold(input.stateRoot, input.targetRoot, input.registerPath);
  return {
    read: async () => {
      const result = await read();
      await requireClear();
      return result;
    },
    replace: async (original, contents, assertAuthority) => {
      const assertExpected = async () => {
        await assertAuthority?.();
        await assertUnchanged(read, original);
      };
      await assertExpected();
      if (original === contents) return requireClear();
      const root = await realpath(input.targetRoot);
      const state = await realpath(input.stateRoot);
      if (isInside(root, state))
        throw failure(
          "Recovery storage must be outside the Task-register target.",
        );
      await mkdir(backupRoot, { recursive: true, mode: 0o700 });
      const recovery = await realpath(backupRoot);
      const metadata = await lstat(backupRoot);
      if (
        recovery !== join(state, "task-register-backups") ||
        !metadata.isDirectory() ||
        metadata.uid !== process.getuid?.() ||
        (metadata.mode & 0o077) !== 0 ||
        isInside(root, recovery)
      )
        throw failure(
          "Task-register backups require an ordinary private directory under the configured state root.",
        );
      const lockPath = recoveryLock(state, resolve(root, input.registerPath));
      const lock = await open(lockPath, "wx", 0o600).catch((error: unknown) => {
        if (!hasCode(error, "EEXIST"))
          throw failure(
            "The Task-register recovery lock could not be created; inspect private storage permissions and space before retrying.",
          );
        throw held();
      });
      const id = randomUUID();
      const temporary = join(dirname(path), `.task-${id}.tmp`);
      let retainCapture = false;
      let staged: FileIdentity | undefined;
      try {
        await assertExpected();
        await lock.writeFile(id);
        await lock.sync();
        const journal = join(recovery, `${id}.json`);
        const backup =
          original === undefined ? undefined : join(recovery, `${id}.original`);
        if (backup !== undefined && original !== undefined) {
          await writeSyncedExclusively(backup, original);
          if (!(await readFile(backup)).equals(Buffer.from(original, "utf8")))
            throw failure("Task-register backup verification failed.");
        }
        const evidence = {
          path: resolve(root, input.registerPath),
          originalSha256: original === undefined ? null : sha256(original),
          intendedSha256: sha256(contents),
          backup: backup ?? null,
          capturePath: temporary,
          createdAt: new Date().toISOString(),
        };
        await writeSyncedExclusively(
          journal,
          `${JSON.stringify({ ...evidence, status: "prepared" }, null, 2)}\n`,
        );
        await syncDirectory(recovery);
        await syncDirectory(state);
        const runtime = await mkdtemp(join(recovery, "runtime-"));
        try {
          const binary = await compileNativeRename(runtime);
          await assertExpected();
          staged = await writeSyncedExclusively(temporary, contents);
          const directory = await open(
            dirname(path),
            constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
          );
          try {
            const targetIdentity =
              original === undefined
                ? null
                : identity(await lstat(path, { bigint: true }));
            await assertExpected();
            // A concurrent replacement after the final check must remain recoverable.
            retainCapture = true;
            const receipt = await runNativeRename({
              binary,
              rootFd: directory.fd,
              root: identity(await directory.stat({ bigint: true })),
              operation: original === undefined ? "exclusive" : "exchange",
              source: basename(temporary),
              target: basename(path),
              sourceIdentity: staged,
              targetIdentity,
            });
            if (receipt.kind === "refused") {
              retainCapture = false;
              throw failure(
                `Task-register publication refused during ${receipt.phase} before changing the register. Refresh before retrying.`,
              );
            }
            if (receipt.kind !== "moved")
              throw failure(
                `Task-register publication ${receipt.kind}. Inspect the lock, journal and capture for ${id} before retrying.`,
              );
            await assertAuthority?.();
            if ((await read()) !== contents)
              throw failure(
                `Task-register publication did not verify. Inspect recovery journal ${id}.`,
              );
            if (original !== undefined && targetIdentity) {
              if (!(await matchesCapture(temporary, original, targetIdentity)))
                throw failure(
                  `The Task register changed during publication. Retained the competing edit at ${temporary}. Reconcile with journal ${id}.`,
                );
              await unlink(temporary);
            }
            staged = undefined;
            await directory.sync();
          } finally {
            await directory.close();
          }
        } finally {
          await rm(runtime, { recursive: true, force: true });
        }
        await writeSyncedExclusively(
          join(recovery, `${id}.verified.json`),
          `${JSON.stringify({ ...evidence, status: "verified" }, null, 2)}\n`,
        );
        await syncDirectory(recovery);
        retainCapture = false;
      } finally {
        await lock.close();
        if (!retainCapture) {
          try {
            if (staged && (await matchesCapture(temporary, contents, staged)))
              await unlink(temporary);
          } finally {
            await unlink(lockPath);
          }
        }
      }
    },
  };
}

async function matchesCapture(
  path: string,
  original: string,
  expected: FileIdentity,
): Promise<boolean> {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat({ bigint: true });
    return (
      stat.isFile() &&
      stat.dev.toString() === expected.dev &&
      stat.ino.toString() === expected.ino &&
      (await file.readFile()).equals(Buffer.from(original, "utf8"))
    );
  } finally {
    await file.close();
  }
}

async function writeSyncedExclusively(
  path: string,
  contents: string,
): Promise<FileIdentity> {
  const file = await open(path, "wx", 0o600);
  try {
    await file.writeFile(contents, "utf8");
    await file.sync();
    return identity(await file.stat({ bigint: true }));
  } finally {
    await file.close();
  }
}

async function syncDirectory(path: string): Promise<void> {
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function assertOrdinaryPath(
  root: string,
  path: string,
): Promise<boolean> {
  let current = await realpath(root);
  const parts = path.split("/");
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const info = await lstat(current).catch((error: unknown) => {
      if (index === parts.length - 1 && hasCode(error, "ENOENT"))
        return undefined;
      throw error;
    });
    if (info === undefined) return false;
    if (
      info.isSymbolicLink() ||
      (index === parts.length - 1 ? !info.isFile() : !info.isDirectory())
    ) {
      throw failure(
        "Task-register paths must contain only ordinary directories and a regular file.",
      );
    }
  }
  return true;
}

async function assertUnchanged(
  read: () => Promise<string | undefined>,
  original: string | undefined,
): Promise<void> {
  if ((await read()) !== original)
    throw failure(
      "The Task register changed after it was read; refresh before retrying.",
    );
}

function isInside(root: string, path: string): boolean {
  const child = relative(root, path);
  return (
    child === "" ||
    (child !== ".." && !child.startsWith("../") && !isAbsolute(child))
  );
}

function failure(message: string): OperationalError {
  return new OperationalError("operational-failure", message);
}

function hasCode(error: unknown, code: string): boolean {
  return (
    error instanceof Error && (error as NodeJS.ErrnoException).code === code
  );
}
