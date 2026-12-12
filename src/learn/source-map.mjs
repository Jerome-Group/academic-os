import { moduleControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { sha256, TextDecoder, withModule } from "./macos.mjs";

function readModuleSourceMap(root) {
  return withModule(root, (read) => {
    const path = moduleControlPaths.sourceMap;
    const bytes = read(path);
    const source =
      bytes === undefined
        ? undefined
        : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
            bytes,
          );
    const map = readSourceMap(source);
    if (map.kind !== "valid") throw new Error(map.finding.evidence);
    const after = read(path);
    if (after === undefined || !after.equals(bytes))
      throw new Error("Source Map changed during observation.");
    return {
      schemaVersion: 1,
      outcome: "read",
      module: root.split("/").at(-1),
      sourceMap: {
        path,
        sha256: sha256(bytes),
        units: map.units,
        exerciseSets: map.exerciseSets,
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
