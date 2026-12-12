import { galleryWeekPaths } from "../contract/media-gallery.js";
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
  if (
    args.length === 3 &&
    args[1] === "--week" &&
    /^(?:[1-9]|1[0-3])$/u.test(args[2])
  ) {
    const week = Number(args[2]);
    const folder = galleryWeekPaths[week - 1];
    const module = args[0].split("/").at(-1);
    return JSON.stringify(
      withModule(args[0], (_, list) => ({
        outcome: "read",
        module,
        week,
        folder,
        transcripts: list(folder)
          .filter(
            (name, _, names) =>
              !name.endsWith(".txt") ||
              !names.includes(`${name.slice(0, -4)}.md`),
          )
          .map((name) => {
            const parts =
              /^(\w+)-(\d{4}-\d{2}-\d{2})-([^/\r\n]+)\.(?:txt|md)$/u.exec(name);
            if (!parts || parts[1] !== module)
              throw new Error("Check the course and transcript name.");
            return {
              date: parts[2],
              purpose: parts[3],
              path: `${folder}/${name}`,
            };
          }),
      })),
    );
  }
  if (args.length !== 1)
    throw new Error(
      "Usage: /usr/bin/osascript -l JavaScript <reader> <resolved-module-root> [--week 1..13]",
    );
  return JSON.stringify(readModuleSourceMap(args[0]));
}
