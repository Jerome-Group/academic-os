import { writtenControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { moduleHeadPath } from "../controls/authority-paths.js";
import { sha256 } from "../controls/canonical-json.js";
import { moduleDataRoles } from "../controls/generated/supported-controls.js";
import { readModuleHead } from "../controls/module-head.js";
import { readControls } from "../controls/read-controls.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordAuthorityPaths,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import {
  contract9HeadSchemaId,
  validateModuleDataGeneration,
} from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import { TextDecoder, withModule } from "./macos.mjs";

function readGeneratedSourceMap(module, headSha256, initial, observe) {
  const headFile = initial.find(({ path }) => path === moduleHeadPath);
  if (!headFile) throw new Error("Generated Module head is absent.");
  const head = readModuleHead(headFile);
  if (
    head.kind !== "read" ||
    head.value.$schema !== contract9HeadSchemaId ||
    head.value.moduleCode !== module
  )
    throw new Error("Generated Contract 9 head is invalid for this Module.");

  const { generation } = head.value;
  const [manifest] = observe([generation.file]);
  if (!manifest || sha256(manifest.bytes) !== generation.byteSha256)
    throw new Error(
      "Generated Module manifest differs from the selected head.",
    );
  const decoded = readStrictJson(manifest.bytes, manifest.path);
  if (
    decoded.kind !== "read" ||
    !validateModuleDataGeneration(decoded.value) ||
    decoded.value.controls.length !== moduleDataRoles.length + 1
  )
    throw new Error(
      "Generated Module manifest lacks the complete control set.",
    );
  const prefix = generation.file.slice(0, -"generation.json".length);
  const paths = decoded.value.controls.map(({ file }) => {
    if (!safeRelativePath(file) || file === "generation.json")
      throw new Error("Unsafe generated Module control path.");
    return prefix + file;
  });
  if (new Set(paths).size !== paths.length)
    throw new Error("Generated Module control paths must be unique.");

  const members = observe(paths);
  const generationFiles = [manifest, ...members];
  const selected = readControls({
    moduleCode: module,
    files: [...initial, ...generationFiles],
  });
  if (
    selected.kind !== "canonical" ||
    selected.coverage !== "validated-module-data"
  )
    throw new Error(
      "Generated Module controls do not match the selected generation.",
    );
  const sourceMap = selected.controls.find(({ role }) => role === "source-map");
  const artifacts = selected.controls.find(({ role }) => role === "artifacts");
  if (!sourceMap || !artifacts)
    throw new Error("Generated Source Map or its artifact control is absent.");

  const confirmed = observe(generationFiles.map(({ path }) => path));
  if (
    confirmed.length !== generationFiles.length ||
    confirmed.some(({ bytes, path }, index) => {
      const expected = generationFiles[index];
      return path !== expected.path || sha256(bytes) !== sha256(expected.bytes);
    })
  )
    throw new Error("Generated Module controls changed during observation.");
  const after = readRecordAuthority(module, observe(recordAuthorityPaths));
  if (after.kind !== "canonical" || after.headSha256 !== headSha256)
    throw new Error("Module record authority changed during observation.");

  const { units, availability, teachingWeeks } = sourceMap.value;
  const requestedArtifacts = new Set(
    units.flatMap(({ lectures, textbook, tutorials, supplementary }) =>
      [
        ...lectures,
        ...textbook,
        ...tutorials.flatMap(({ sources }) => sources),
        ...supplementary,
      ].map(({ artifact }) => artifact.id),
    ),
  );
  return {
    schemaVersion: 1,
    outcome: "canonical",
    module,
    selectorSha256: headSha256,
    sourceMap: {
      path: sourceMap.path,
      sha256: sha256(members.find(({ path }) => path === sourceMap.path).bytes),
      units,
      availability,
      teachingWeeks,
      artifactPaths: artifacts.value.artifacts
        .filter(({ id }) => requestedArtifacts.has(id))
        .map(({ id, path }) => ({ id, path })),
    },
  };
}

function readModuleSourceMap(root) {
  const module = root.split("/").at(-1);
  return withModule(root, (read) => {
    const observe = (paths) =>
      paths.flatMap((path) => {
        if (!safeRelativePath(path)) throw new Error("Unsafe control path.");
        const bytes = read(path);
        return bytes === undefined ? [] : [{ kind: "file", path, bytes }];
      });
    const initial = observe(recordAuthorityPaths);
    const before = readRecordAuthority(module, initial);
    if (before.kind === "canonical")
      return readGeneratedSourceMap(
        module,
        before.headSha256,
        initial,
        observe,
      );
    const authority = () =>
      readRecordAuthority(module, observe(recordAuthorityPaths));
    if (before.kind === "legacy") {
      const path = writtenControlPaths.sourceMap;
      const [source] = observe([path]);
      const map = readSourceMap(
        source &&
          new TextDecoder("utf-8", { fatal: true }).decode(source.bytes),
      );
      if (map.kind !== "valid")
        throw new Error(`Missing or invalid legacy Source Map at ${path}.`);
      const digest = sha256(source.bytes);
      const [after] = observe([path]);
      if (after === undefined || sha256(after.bytes) !== digest)
        throw new Error("Legacy Source Map changed during observation.");
      if (authority().kind !== "legacy")
        throw new Error("Module record authority changed during observation.");
      return {
        schemaVersion: 1,
        outcome: "legacy",
        module,
        sourceMap: {
          path,
          sha256: digest,
          units: map.units,
          exerciseSets: map.exerciseSets,
        },
      };
    }

    if (!/^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(module))
      throw new Error(
        "Use an ordinary Module directory with its module code as basename.",
      );
    const references = selectedRecordReferences(before.selector);
    const selection = readSelectedModuleRecords(
      before,
      observe(references.map(({ path }) => path)),
    );
    const after = authority();
    if (
      after.kind !== "selected" ||
      after.selectorSha256 !== before.selectorSha256
    )
      throw new Error("Module record authority changed during observation.");
    const reference = references.find(({ kind }) => kind === "source-map");
    const source = selection.records.get("source-map");
    if (reference === undefined || source === undefined)
      throw new Error("Selected Source Map is absent.");
    return {
      schemaVersion: 1,
      outcome: "selected",
      module,
      selectorSha256: before.selectorSha256,
      sourceMap: {
        path: reference.path,
        sha256: reference.digest,
        units: source.units,
        exerciseSets: source.exercise_sets ?? [],
      },
    };
  });
}

export function run(args) {
  if (args.length !== 1)
    throw new Error(
      "Usage: /usr/bin/osascript -l JavaScript <reader> <resolved-module-root>",
    );
  return JSON.stringify(readModuleSourceMap(args[0]));
}
