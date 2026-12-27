import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { optionalLstat } from "../mounted/seed-file.js";

export type RecordAllocation = {
  path: string;
  sha256: string;
  published: number;
  verified: number;
  mapBefore: string | null;
};

export async function openRecordState(root: string, stateRoot: string) {
  const state = await realpath(stateRoot);
  if (isContainedBy(root, state))
    throw new Error(
      "Finish record recovery must be outside the academic target.",
    );
  const directory = join(state, "finish-records");
  await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
    if (!alreadyExists(error)) throw error;
  });
  const info = await lstat(directory);
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o077) !== 0 ||
    (await realpath(directory)) !== directory
  )
    throw new Error(
      "Finish record recovery requires a private ordinary directory.",
    );
  const path = join(directory, "publications.sqlite");
  if (!(await optionalLstat(path))) {
    await open(path, "wx", 0o600).then(
      (file) => file.close(),
      (error: unknown) => {
        if (!alreadyExists(error)) throw error;
      },
    );
  }
  const file = await lstat(path);
  if (
    !file.isFile() ||
    file.nlink !== 1 ||
    file.uid !== process.getuid?.() ||
    (file.mode & 0o077) !== 0
  )
    throw new Error(
      "Finish record recovery requires a private ordinary database.",
    );
  const database = new DatabaseSync(path, { timeout: 5_000 });
  try {
    database.exec(`
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS publications (
        root TEXT NOT NULL,
        digest TEXT NOT NULL,
        area TEXT NOT NULL,
        sequence INTEGER NOT NULL CHECK (sequence BETWEEN 1 AND 9999),
        path TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
        verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1) AND verified <= published),
        mapBefore TEXT,
        PRIMARY KEY (root, digest),
        UNIQUE (root, area, sequence)
      ) STRICT;
    `);
  } catch (error) {
    database.close();
    throw error;
  }
  return { database, directory };
}

export async function hasRecordAllocation(
  root: string,
  stateRoot: string,
  digest: string,
): Promise<boolean> {
  const { database } = await openRecordState(root, stateRoot);
  try {
    return Boolean(
      database
        .prepare("SELECT 1 FROM publications WHERE root = ? AND digest = ?")
        .get(root, digest),
    );
  } finally {
    database.close();
  }
}

function alreadyExists(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}
