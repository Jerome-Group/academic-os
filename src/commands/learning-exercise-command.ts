import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { hashMaterializedSource } from "../mounted/hash-materialized-source.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import { readSafeFile, resolveSafeFile } from "../mounted/read-safe-file.js";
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
  const sourceMapPath = moduleControlPaths.sourceMap;
  const components = sourceMapPath.split("/");
  await ensureMaterialized(
    await resolveSafeFile(root, components, "Source Map"),
    "entry",
  );
  const source = await readSafeFile(root, components, "Source Map");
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
  if ((await readSafeFile(root, components, "Source Map")) !== source)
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
    sourceMapPath,
    sourceMapSha256: createHash("sha256").update(source).digest("hex"),
    sources,
    writes: [],
  };
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${set.block}: tutorial pattern; units ${set.units.join(", ")}\n`,
  );
}
