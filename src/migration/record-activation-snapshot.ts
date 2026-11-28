import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { sha256, type ControlObservation } from "../controls/index.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { OperationalError } from "../operational-error.js";
import { moduleRecordPreviewPaths } from "./module-records.js";

export type FileStamp = {
  dev: number;
  ino: number;
  size: number;
  mtimeMs: string;
  mode: number;
  uid: number;
};
export type SourceAssertion = {
  path: string;
  sha256: string | null;
  metadata: FileStamp | null;
};
export async function recordSnapshot(
  root: string,
  paths = moduleRecordPreviewPaths,
) {
  for (const path of paths) {
    const metadata = await lstat(join(root, path)).catch((error: unknown) => {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      )
        throw error;
    });
    if (metadata !== undefined)
      await ensureMaterialized(join(root, path), "entry");
  }
  const files = await observeControlFiles(root, paths);
  const assertions: SourceAssertion[] = [];
  for (const path of paths) {
    const file = files.find((file) => file.path === path);
    if (file === undefined) {
      assertions.push({ path, sha256: null, metadata: null });
      continue;
    }
    if (file.kind !== "file")
      throw refusal(`Unreadable activation source: ${path}.`);
    await ensureMaterialized(join(root, path), "entry");
    const stat = await lstat(join(root, path));
    if (!stat.isFile() || stat.nlink !== 1)
      throw refusal(
        `Activation source is not an ordinary singly linked file: ${path}.`,
      );
    assertions.push({
      path,
      sha256: sha256(file.bytes),
      metadata: {
        dev: stat.dev,
        ino: stat.ino,
        size: stat.size,
        mtimeMs: String(stat.mtimeMs),
        mode: stat.mode,
        uid: stat.uid,
      },
    });
  }
  return { files, assertions };
}
export async function activationRootIdentity(root: string) {
  const identities = [];
  for (const path of [root, join(root, "00 Module Admin")]) {
    const stat = await lstat(path);
    if (!stat.isDirectory() || (await realpath(path)) !== path)
      throw refusal(
        "Activation target ancestry must be ordinary and canonical.",
      );
    await ensureMaterialized(path, "entry");
    identities.push({ dev: stat.dev, ino: stat.ino });
  }
  return identities;
}
export function readableSource(
  files: readonly ControlObservation[],
  path: string,
) {
  const file = files.find((file) => file.path === path);
  if (file?.kind !== "file")
    throw refusal(`Missing activation source ${path}.`);
  return Buffer.from(file.bytes);
}
export function refusal(message: string) {
  return new OperationalError("invalid-target", message);
}
