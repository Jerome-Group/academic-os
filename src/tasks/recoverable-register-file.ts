import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  unlink,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

import { sha256 } from "../checksum.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import { OperationalError } from "../operational-error.js";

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
  return {
    read,
    replace: async (original, contents, assertAuthority) => {
      const assertExpected = async () => {
        await assertAuthority?.();
        await assertUnchanged(read, original);
      };
      await assertExpected();
      if (original === contents) return;
      const root = await realpath(input.targetRoot);
      const state = await realpath(input.stateRoot);
      if (isInside(root, state))
        throw failure(
          "Recovery storage must be outside the Task-register target.",
        );
      await mkdir(backupRoot, { recursive: true, mode: 0o700 });
      const recovery = await realpath(backupRoot);
      if (isInside(root, recovery))
        throw failure(
          "Recovery storage must be outside the Task-register target.",
        );
      const lockPath = join(
        recovery,
        `${sha256(resolve(root, input.registerPath))}.lock`,
      );
      const lock = await open(lockPath, "wx", 0o600).catch((error: unknown) => {
        if (!hasCode(error, "EEXIST"))
          throw failure(
            "The Task-register recovery lock could not be created; inspect private storage permissions and space before retrying.",
          );
        throw failure(
          "Another Task-register write is active or interrupted; inspect its recovery lock before retrying.",
        );
      });
      const temporary = `${path}.${randomUUID()}.tmp`;
      try {
        await assertExpected();
        const id = randomUUID();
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
          createdAt: new Date().toISOString(),
        };
        await writeSyncedExclusively(
          journal,
          `${JSON.stringify({ ...evidence, status: "prepared" }, null, 2)}\n`,
        );
        await syncDirectory(recovery);
        await syncDirectory(state);
        if (original === undefined) {
          await assertExpected();
          await writeSyncedExclusively(path, contents);
        } else {
          await writeSyncedExclusively(temporary, contents);
          await assertExpected();
          await rename(temporary, path);
        }
        if ((await read()) !== contents)
          throw failure(
            "Task-register publication did not verify; retain its recovery journal.",
          );
        await syncDirectory(dirname(path));
        await writeSyncedExclusively(
          join(recovery, `${id}.verified.json`),
          `${JSON.stringify({ ...evidence, status: "verified" }, null, 2)}\n`,
        );
        await syncDirectory(recovery);
      } finally {
        await unlink(temporary).catch(() => undefined);
        await lock.close();
        await unlink(lockPath);
      }
    },
  };
}

async function writeSyncedExclusively(
  path: string,
  contents: string,
): Promise<void> {
  const file = await open(path, "wx", 0o600);
  try {
    await file.writeFile(contents, "utf8");
    await file.sync();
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
