import { randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  open,
  opendir,
  realpath,
  unlink,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { ensureMaterialized } from "./ensure-materialized.js";
import { OperationalError } from "../operational-error.js";

export async function ordinaryDirectory(path: string, create = false) {
  if (create)
    await mkdir(path, { mode: 0o700 }).catch((error: unknown) => {
      if (!hasCode(error, "EEXIST")) throw error;
    });
  const metadata = await lstat(path);
  if (!metadata.isDirectory() || (await realpath(path)) !== path)
    throw failure("Module records require ordinary, canonical directories.");
  await ensureMaterialized(path, "entry");
  if (create) await syncDirectory(dirname(path));
}

export async function retainExactFile(path: string, expected: Buffer) {
  const directory = dirname(path);
  const prefix = `.record-write-${basename(path, ".json")}-`;
  const originalDirectory = await lstat(directory);
  await checkDirectoryIdentity();
  if (!(await readRetainedFile(path, expected))) {
    const temporary = join(directory, `${prefix}${randomUUID()}`);
    const file = await open(temporary, "wx", 0o600);
    const temporaryIdentity = await file.stat();
    try {
      try {
        await file.writeFile(expected);
        await file.sync();
      } finally {
        await file.close();
      }
      await checkDirectoryIdentity();
      await link(temporary, path).catch((error: unknown) => {
        if (!hasCode(error, "EEXIST")) throw error;
      });
      await syncDirectory(directory);
    } finally {
      await checkDirectoryIdentity();
      await unlinkRecordAlias(temporary, temporaryIdentity);
    }
  }
  const retained = await readRetainedFile(path, expected);
  if (!retained) throw failure("A retained Module record disappeared.");
  if (retained.nlink === 2) {
    for await (const entry of await opendir(directory)) {
      if (
        entry.isFile() &&
        entry.name.startsWith(prefix) &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(
          entry.name.slice(prefix.length),
        )
      ) {
        await checkDirectoryIdentity();
        if (await unlinkRecordAlias(join(directory, entry.name), retained))
          break;
      }
    }
  }
  if ((await readRetainedFile(path, expected))?.nlink !== 1)
    throw failure("A retained Module record has an unexplained hard link.");
  await checkDirectoryIdentity();
  await syncDirectory(directory);

  async function checkDirectoryIdentity() {
    const current = await lstat(directory);
    if (
      !current.isDirectory() ||
      !sameIdentity(current, originalDirectory) ||
      (await realpath(directory)) !== directory
    )
      throw failure("Module record retention directory changed.");
  }
}

async function unlinkRecordAlias(path: string, identity: Stats) {
  const current = await lstat(path).catch((error: unknown) => {
    if (!hasCode(error, "ENOENT")) throw error;
  });
  if (!current?.isFile() || !sameIdentity(current, identity)) return false;
  await unlink(path);
  return true;
}

function sameIdentity(left: Stats, right: Stats) {
  return left.dev === right.dev && left.ino === right.ino;
}

async function readRetainedFile(path: string, expected: Buffer) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  ).catch((error: unknown) => {
    if (hasCode(error, "ENOENT")) return undefined;
    throw error;
  });
  if (file === undefined) return undefined;
  try {
    const metadata = await file.stat();
    if (
      !metadata.isFile() ||
      metadata.size !== expected.byteLength ||
      !(await file.readFile()).equals(expected)
    )
      throw failure(
        "A retained Module record conflicts with the expected bytes.",
      );
    await file.sync();
    return metadata;
  } finally {
    await file.close();
  }
}

export async function syncDirectory(path: string) {
  const directory = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

function hasCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}
function failure(message: string) {
  return new OperationalError("operational-failure", message);
}
