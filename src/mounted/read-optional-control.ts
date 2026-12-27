import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";

import { OperationalError } from "../operational-error.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { isContainedBy } from "./is-contained-by.js";
import { readNoFollow } from "./read-safe-file.js";

class InvalidControlPath extends OperationalError {}

export async function readOptionalControl(
  root: string,
  relativePath: string,
  checkMaterialized = false,
): Promise<string | undefined> {
  try {
    const path = await findOrdinaryControlFile(
      root,
      relativePath,
      checkMaterialized,
    );
    if (path === undefined) return undefined;
    return await readNoFollow(path);
  } catch (error) {
    if (error instanceof InvalidControlPath) return undefined;
    if (error instanceof OperationalError) throw error;
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "ENOENT" ||
        error.code === "ENOTDIR" ||
        error.code === "EISDIR" ||
        error.code === "ELOOP")
    ) {
      return undefined;
    }
    throw new OperationalError(
      "operational-failure",
      `Control cannot be read: ${relativePath}.`,
    );
  }
}

export async function findOrdinaryControlFile(
  root: string,
  relativePath: string,
  checkMaterialized: boolean,
): Promise<string | undefined> {
  let path = root;
  const components = relativePath.split("/");
  for (const [index, component] of components.entries()) {
    if (component === "" || component === "." || component === "..") {
      throw new InvalidControlPath(
        "operational-failure",
        "Control path must be relative to its root.",
      );
    }
    path = join(path, component);
    const metadata = await optionalMetadata(path);
    if (metadata === undefined) return undefined;
    const final = index === components.length - 1;
    if (
      metadata.isSymbolicLink() ||
      (final ? !metadata.isFile() : !metadata.isDirectory())
    ) {
      throw new InvalidControlPath(
        "operational-failure",
        final
          ? `Control must be an ordinary file: ${relativePath}.`
          : `Control ancestor must be an ordinary directory: ${component}.`,
      );
    }
    if (checkMaterialized) await ensureMaterialized(path, "entry");
    if (!isContainedBy(root, await realpath(path)))
      throw new InvalidControlPath(
        "operational-failure",
        "Control path is outside its root.",
      );
  }
  return path;
}

async function optionalMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
}
