import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
export const maximumFileBytes = 64 * 1024 * 1024;
export async function requireDirectory(path: string): Promise<void> {
  const info = await lstat(path);
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o7777) !== 0o700
  )
    throw new Error(
      "Task recovery needs private ordinary directories owned by the current user.",
    );
}

export async function readPrivateFile(
  path: string,
  limit = maximumFileBytes,
): Promise<string> {
  return decodePrivateFile(await readPrivateFileBytes(path, limit));
}

export function decodePrivateFile(bytes: Buffer): string {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
}

export async function readPrivateFileBytes(
  path: string,
  limit = maximumFileBytes,
): Promise<Buffer> {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.uid !== process.getuid?.() ||
      (info.mode & 0o7777) !== 0o600 ||
      info.size > limit
    )
      throw new Error("Unsafe or oversized Task recovery file.");
    const bytes = await file.readFile();
    if (bytes.length > limit)
      throw new Error("Unsafe or oversized Task recovery file.");
    return bytes;
  } finally {
    await file.close();
  }
}

export async function publish(
  directory: string,
  name: string,
  bytes: string,
  options?: { replaceExisting: true },
): Promise<void> {
  if (Buffer.byteLength(bytes) > maximumFileBytes)
    throw new Error(
      "Task recovery snapshot exceeds its private storage limit.",
    );
  const temporary = join(directory, `.capture-${randomUUID()}.tmp`);
  const file = await open(temporary, "wx", 0o600);
  try {
    await file.writeFile(bytes, "utf8");
    await file.sync();
  } finally {
    await file.close();
  }
  try {
    const destination = join(directory, name);
    if (options?.replaceExisting) {
      await readPrivateFile(destination);
    } else {
      try {
        await lstat(destination);
        throw new Error(
          "An immutable Task recovery publication already exists.",
        );
      } catch (error) {
        if (!hasCode(error, "ENOENT")) throw error;
      }
    }
    await rename(temporary, destination);
    await syncDirectory(directory);
    if ((await readPrivateFile(destination)) !== bytes)
      throw new Error(
        "Task recovery publication failed readback verification.",
      );
  } finally {
    await unlink(temporary).catch((error: unknown) => {
      if (!hasCode(error, "ENOENT")) throw error;
    });
  }
}

export async function syncDirectory(path: string): Promise<void> {
  const directory = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
