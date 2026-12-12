import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";

import { OperationalError } from "../operational-error.js";
import { isContainedBy } from "./is-contained-by.js";

export async function readSafeFile(
  root: string,
  components: readonly string[],
  label: string,
): Promise<string> {
  const current = await resolveSafeFile(root, components, label);
  try {
    return await readNoFollow(current);
  } catch {
    throw new OperationalError("invalid-target", `${label} cannot be read.`);
  }
}

export async function resolveSafeFile(
  root: string,
  components: readonly string[],
  label: string,
): Promise<string> {
  let current = root;
  for (const [index, component] of components.entries()) {
    current = join(current, component);
    let metadata: Awaited<ReturnType<typeof lstat>>;
    try {
      metadata = await lstat(current);
    } catch {
      throw new OperationalError(
        "invalid-target",
        `${label} component cannot be read: ${component}.`,
      );
    }
    if (metadata.isSymbolicLink()) {
      throw new OperationalError(
        "symlink-target",
        `${label} component is a symbolic link: ${component}.`,
      );
    }
    const final = index === components.length - 1;
    if (final ? !metadata.isFile() : !metadata.isDirectory()) {
      throw new OperationalError(
        "invalid-target",
        `${label} component has the wrong type: ${component}.`,
      );
    }
    const resolved = await realpath(current);
    if (!isContainedBy(root, resolved)) {
      throw new OperationalError(
        "out-of-root",
        `${label} resolves outside the module root.`,
      );
    }
  }
  return current;
}

export async function readNoFollow(
  path: string,
  maximumBytes?: number,
): Promise<string> {
  const bytes = await readBytesNoFollow(path, maximumBytes);
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
}

export async function readBytesNoFollow(
  path: string,
  maximumBytes?: number,
): Promise<Buffer> {
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) throw new Error("Path is not a regular file.");
    if (maximumBytes !== undefined && metadata.size > maximumBytes) {
      throw new Error("File exceeds the permitted size.");
    }
    const bytes = await handle.readFile();
    if (maximumBytes !== undefined && bytes.byteLength > maximumBytes) {
      throw new Error("File exceeds the permitted size.");
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

export async function independentFile(path: string) {
  const first = await lstat(path, { bigint: true });
  let current = first;
  const until = Math.min(Number(first.ctimeMs) + 15000, Date.now() + 12000);
  for (
    let wait = 100;
    current.isFile() && current.nlink === 2n && Date.now() < until;
    wait = Math.min(1000, wait * 2)
  ) {
    await delay(wait);
    current = await lstat(path, { bigint: true });
    if (
      current.dev !== first.dev ||
      current.ino !== first.ino ||
      current.mtimeNs !== first.mtimeNs ||
      current.size !== first.size
    )
      throw new Error(
        "File changed during synchronization. Inspect it before retrying.",
      );
  }
  if (!current.isFile() || current.nlink !== 1n)
    throw new Error(
      "Expected an independent regular file. Preserve any linked copies and retry after synchronization.",
    );
  return current;
}
