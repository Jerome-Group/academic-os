import {
  moduleHeadPath,
  recordSelectorPath,
} from "../../controls/authority-paths.js";
import { sha256 } from "../../controls/canonical-json.js";
import { moduleDataRoles } from "../../controls/generated/supported-controls.js";
import { readControls } from "../../controls/read-controls.js";
import { safeRelativePath } from "../../controls/safe-relative-path.js";
import {
  validateHead,
  validateModuleDataGeneration,
} from "../../controls/schema-registry.js";
import { readStrictJson } from "../../controls/strict-json.js";
import { recordSnapshot } from "../record-activation-snapshot.js";

export async function observeTransitionHead(root: string) {
  const { files, assertions } = await recordSnapshot(root, [
    moduleHeadPath,
    recordSelectorPath,
  ]);
  if (files.some(({ path }) => path === recordSelectorPath)) return undefined;
  const file = files.find(({ path }) => path === moduleHeadPath);
  return file?.kind === "file" ? { file, assertions } : undefined;
}

export async function observeTransitionGraph(
  root: string,
  moduleCode: string,
  authority: NonNullable<Awaited<ReturnType<typeof observeTransitionHead>>>,
) {
  const headFile = authority.file;
  const head = readStrictJson(headFile.bytes, moduleHeadPath);
  if (head.kind !== "read" || !validateHead(head.value)) return undefined;
  const prefix = `.academic-os/control-generations/${head.value.generation.id}/`;
  const generationPath = prefix + "generation.json";
  if (head.value.generation.file !== generationPath) return undefined;
  const generationSnapshot = await recordSnapshot(root, [generationPath]);
  const [generationFile] = generationSnapshot.files;
  if (
    generationFile?.kind !== "file" ||
    sha256(generationFile.bytes) !== head.value.generation.byteSha256
  )
    return undefined;
  const generation = readStrictJson(generationFile.bytes, generationPath);
  if (
    generation.kind !== "read" ||
    !validateModuleDataGeneration(generation.value) ||
    generation.value.controls.length > moduleDataRoles.length + 1 ||
    generation.value.controls.some(
      ({ file }) => !safeRelativePath(file) || file === "generation.json",
    )
  )
    return undefined;
  const paths = generation.value.controls.map(({ file }) => prefix + file);
  if (new Set(paths).size !== paths.length) return undefined;
  const controls = await recordSnapshot(root, paths);
  const read = readControls({
    moduleCode,
    files: [headFile, generationFile, ...controls.files],
  });
  return read.kind === "canonical" && read.coverage === "validated-module-data"
    ? {
        kind: "checked" as const,
        read,
        assertions: [...generationSnapshot.assertions, ...controls.assertions],
      }
    : { kind: "refused" as const, diagnostics: read.diagnostics };
}
