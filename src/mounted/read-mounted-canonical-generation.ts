import { moduleHeadPath } from "../controls/authority-paths.js";
import { sha256 } from "../controls/canonical-json.js";
import { moduleDataRoles } from "../controls/generated/supported-controls.js";
import { readControls } from "../controls/read-controls.js";
import {
  readRecordAuthority,
  recordAuthorityPaths,
} from "../controls/record-selection.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import {
  generationSchemaId,
  moduleDataGenerationSchemaId,
  validateGeneration,
  validateHead,
  validateModuleDataGeneration,
} from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import type { ControlObservation } from "../controls/types.js";
import { OperationalError } from "../operational-error.js";
import { observeControlFiles } from "./observe-module-controls.js";

export async function readMountedCanonicalGeneration({
  root,
  moduleCode,
  headSha256,
}: {
  root: string;
  moduleCode: string;
  headSha256: string | null;
}) {
  const authority = await observeControlFiles(root, recordAuthorityPaths);
  const selected = readRecordAuthority(moduleCode, authority);
  if (selected.kind !== "canonical" || selected.headSha256 !== headSha256)
    throw authorityChanged();

  const files = [...authority];
  const generationPaths = await observeGenerationFiles(root, moduleCode, files);
  const verificationPaths = new Set<string>();
  let read = readControls({ moduleCode, files }, (path) =>
    verificationPaths.add(path),
  );
  const paths = new Set([...recordAuthorityPaths, ...generationPaths]);
  if (read.kind === "canonical") {
    const additional = [...verificationPaths].filter(
      (path) => !paths.has(path),
    );
    for (const path of additional) {
      paths.add(path);
      const [file] = await observeControlFiles(root, [path]);
      if (file?.kind === "unreadable")
        throw new OperationalError(
          "invalid-target",
          `Cannot observe canonical verification input at ${path}: ${file.reason}`,
        );
      if (file) files.push(file);
    }
    if (additional.length > 0) read = readControls({ moduleCode, files });
  }

  const expected = new Map(files.map((file) => [file.path, byteDigest(file)]));
  return {
    read,
    async revalidate() {
      const current = await observeControlFiles(root, recordAuthorityPaths);
      const selection = readRecordAuthority(moduleCode, current);
      if (selection.kind !== "canonical" || selection.headSha256 !== headSha256)
        throw authorityChanged();
      for (const path of paths) {
        if (recordAuthorityPaths.includes(path)) continue;
        const [file] = await observeControlFiles(root, [path]);
        if (byteDigest(file) !== expected.get(path))
          throw new OperationalError(
            "invalid-target",
            `Canonical Module input changed during preparation at ${path}.`,
          );
      }
      const after = readRecordAuthority(
        moduleCode,
        await observeControlFiles(root, recordAuthorityPaths),
      );
      if (after.kind !== "canonical" || after.headSha256 !== headSha256)
        throw authorityChanged();
    },
  };
}

async function observeGenerationFiles(
  root: string,
  moduleCode: string,
  files: ControlObservation[],
): Promise<string[]> {
  const head = files.find(({ path }) => path === moduleHeadPath);
  if (head?.kind !== "file") return [];
  const parsed = readStrictJson(head.bytes, head.path);
  if (
    parsed.kind !== "read" ||
    !validateHead(parsed.value) ||
    parsed.value.moduleCode !== moduleCode
  )
    return [];
  const { generation } = parsed.value;
  const prefix = `.academic-os/control-generations/${generation.id}/`;
  if (generation.file !== `${prefix}generation.json`) return [];
  const [manifest] = await observeControlFiles(root, [generation.file]);
  if (!manifest) return [generation.file];
  files.push(manifest);
  if (
    manifest.kind !== "file" ||
    sha256(manifest.bytes) !== generation.byteSha256
  )
    return [generation.file];
  const body = readStrictJson(manifest.bytes, manifest.path);
  if (body.kind !== "read") return [generation.file];
  const value = body.value;
  const controls =
    generation.schema === moduleDataGenerationSchemaId &&
    validateModuleDataGeneration(value)
      ? value.controls
      : generation.schema === generationSchemaId && validateGeneration(value)
        ? value.controls
        : [];
  if (controls.length > moduleDataRoles.length + 1)
    throw new OperationalError(
      "invalid-target",
      "Canonical generation declares more controls than supported roles.",
    );
  const paths = [
    ...new Set(
      controls
        .filter(
          ({ file }) => safeRelativePath(file) && file !== "generation.json",
        )
        .map(({ file }) => prefix + file),
    ),
  ];
  files.push(...(await observeControlFiles(root, paths)));
  return [generation.file, ...paths];
}

function byteDigest(file: ControlObservation | undefined) {
  return file?.kind === "file" ? sha256(file.bytes) : file?.kind;
}

function authorityChanged() {
  return new OperationalError(
    "invalid-target",
    "Module record authority changed during observation.",
  );
}
