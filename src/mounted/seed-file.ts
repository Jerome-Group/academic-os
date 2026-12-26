import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { OperationalError } from "../operational-error.js";
import { seedFileBytes } from "../seed/seed-operation-bytes.js";
import type { SeedOperation } from "../seed/types.js";
import { ensureMaterialized } from "./ensure-materialized.js";

export async function inspectSeedOperation(
  root: string,
  operation: SeedOperation,
): Promise<"absent" | "matching" | "conflict"> {
  const path = containedSeedPath(root, operation.path);
  const metadata = await optionalLstat(path);
  if (metadata === undefined) return "absent";
  if (metadata.isSymbolicLink()) return "conflict";
  if (operation.kind === "directory") {
    return metadata.isDirectory() ? "matching" : "conflict";
  }
  if (!metadata.isFile()) return "conflict";
  try {
    await ensureMaterialized(path, "entry");
  } catch (error) {
    if (
      error instanceof OperationalError &&
      error.code === "unresolved-placeholder"
    )
      return "conflict";
    throw error;
  }
  return (await readFile(path)).equals(seedFileBytes(operation))
    ? "matching"
    : "conflict";
}

export async function createSeedOperation(
  root: string,
  operation: SeedOperation,
): Promise<void> {
  const path = containedSeedPath(root, operation.path);
  if (operation.kind === "directory") {
    await mkdir(path);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, seedFileBytes(operation), { flag: "wx" });
}

export async function optionalLstat(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function containedSeedPath(root: string, operationPath: string): string {
  const candidate = resolve(root, operationPath);
  const pathFromRoot = relative(root, candidate);
  if (
    pathFromRoot === "" ||
    pathFromRoot === ".." ||
    pathFromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) ||
    isAbsolute(pathFromRoot)
  ) {
    throw new OperationalError(
      "out-of-root",
      `Seed operation escapes its target root: ${operationPath}.`,
    );
  }
  return candidate;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error;
}
