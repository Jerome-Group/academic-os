import { writtenControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { sha256 } from "../controls/canonical-json.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordAuthorityPaths,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import { TextDecoder, withModule } from "./macos.mjs";

function readModuleSourceMap(root) {
  const module = root.split("/").at(-1);
  return withModule(root, (read) => {
    const observe = (paths) =>
      paths.flatMap((path) => {
        if (!safeRelativePath(path)) throw new Error("Unsafe control path.");
        const bytes = read(path);
        return bytes === undefined ? [] : [{ kind: "file", path, bytes }];
      });
    const authority = () =>
      readRecordAuthority(module, observe(recordAuthorityPaths));
    const before = authority();
    if (before.kind === "canonical")
      throw new Error(
        "Native Module control authority is unsupported by the copied reader.",
      );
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
