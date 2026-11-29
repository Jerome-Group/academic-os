import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { readSourceMap } from "../conformance/source-map.js";
import { hashMaterializedSource } from "../mounted/hash-materialized-source.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import {
  readSelectedControls,
  selectedControl,
  selectedControlEvidence,
} from "../mounted/read-selected-control.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runLearningExerciseCommand(
  args: string[],
  json: boolean,
): Promise<void> {
  const usage =
    "Usage: academic-os learning exercise --root <module-root> --target <exercise-set block> [--json]";
  const { values } = parseArgumentTokens({
    arguments: args,
    command: "exercise",
    valueFlags: ["--root", "--target"],
    booleanFlags: ["--json"],
    usage,
  });
  const suppliedRoot = values.get("--root");
  const target = values.get("--target");
  if (!suppliedRoot || !target)
    throw new OperationalError("invalid-arguments", usage);
  const root = resolve(suppliedRoot);
  if ((await realpath(root)) !== root || !(await lstat(root)).isDirectory())
    throw new OperationalError(
      "invalid-target",
      "Exercise selection requires an ordinary module root.",
    );
  const mapPath = ["00 Module Admin", "40 Source Map.yaml"];
  const selected = await readSelectedControls(root, basename(root));
  const selectedMap = selected
    ? selectedControl(selected, "source-map")
    : undefined;
  if (!selectedMap) await ensureMaterialized(join(root, ...mapPath));
  const source =
    selectedMap?.text ?? (await readSafeFile(root, mapPath, "Source Map"));
  const map = readSourceMap(source);
  if (map.kind !== "valid")
    throw new OperationalError("invalid-target", map.finding.evidence);
  const set = map.exerciseSets.find((entry) => entry.block === target);
  if (!set)
    throw new OperationalError(
      "missing-target",
      "No exact module-level exercise set matches the target.",
    );
  const sources = [];
  for (const entry of set.sources) {
    sources.push({
      ...entry,
      ...(await hashMaterializedSource(root, entry.file)),
    });
  }
  const after = selected
    ? await readSelectedControls(root, basename(root))
    : undefined;
  if (
    selected
      ? after?.selectorSha256 !== selected.selectorSha256
      : (await readSafeFile(root, mapPath, "Source Map")) !== source
  )
    throw new OperationalError(
      "invalid-target",
      "Source Map changed during selection.",
    );
  const report = {
    outcome: "selected",
    activity: "exercise",
    pattern: "tutorial",
    target: set.block,
    units: set.units,
    exercises: set.exercises,
    workspace: `70 Learning/20 Tutorials/${set.block}`,
    sourceMapSha256:
      selectedMap?.sha256 ?? createHash("sha256").update(source).digest("hex"),
    ...(selected
      ? {
          selectedControls: selectedControlEvidence(selected),
          sourceMapPath: selectedMap?.path,
        }
      : {}),
    sources,
    writes: [],
  };
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${set.block}: tutorial pattern; units ${set.units.join(", ")}\n`,
  );
}
