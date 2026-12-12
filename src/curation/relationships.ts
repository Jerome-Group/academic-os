import {
  readSourceMap,
  type SourceMapUnitEntry,
  type SourceMapExerciseSet,
} from "../conformance/source-map.js";
import type { Placement } from "./records.js";

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
export type StudyMap = {
  units: Mutable<SourceMapUnitEntry>[];
  exercise_sets?: Mutable<SourceMapExerciseSet>[];
};
export function studyMap(text: string): StudyMap {
  const checked = readSourceMap(text);
  if (checked.kind !== "valid") throw new Error(checked.finding.evidence);
  return JSON.parse(text);
}

export function relate(map: StudyMap, p: Placement) {
  const { destination: file, role, locator, units, section, block } = p;
  if (
    units.includes("Course materials") &&
    !map.units.some((u) => u.unit === "Course materials")
  ) {
    map.units.push({
      unit: "Course materials",
      source: {
        topics: ["Course materials"],
        lectures: [],
        textbook: [],
        tutorials: [],
      },
    });
  }
  if (
    !units.length ||
    units.some((name) => !map.units.some((u) => u.unit === name))
  )
    throw new Error(
      "Confirm which current Source Map units teach this material.",
    );
  if (section === "tutorials") {
    const shared = map.exercise_sets?.find((s) => s.block === block);
    if (shared) {
      if (shared.units.some((name) => !units.includes(name)))
        throw new Error(
          `Exercise set ${block} spans additional units. Confirm scope.`,
        );
      for (const u of units)
        if (!shared.units.includes(u)) shared.units.push(u);
      const source = shared.sources.find((s) => s.file === file);
      if (!source) shared.sources.push({ file, role, locator });
      else source.role = role;
    }
  }
  for (const { unit, source } of map.units) {
    if (!units.includes(unit)) continue;
    if (section !== "tutorials") {
      source[section] ??= [];
      const files = source[section];
      if (!files.includes(file)) files.push(file);
      continue;
    }
    source.tutorials = source.tutorials.filter((entry) => entry !== file);
    for (const key of [
      "lectures",
      "supplementary_materials",
      "practice_tests",
      "past_papers",
      "historical_reference",
    ] as const) {
      const list = source[key];
      if (list?.includes(file))
        source[key] = list.filter((item) => item !== file);
    }
    if (map.exercise_sets?.some((s) => s.block === block)) continue;
    const existing = source.tutorials.find(
      (e) => typeof e !== "string" && e.block === block,
    );
    if (!existing || typeof existing === "string") {
      source.tutorials.push({
        block,
        exercises: block,
        sources: [{ file, role, locator }],
      });
    } else {
      const item = existing.sources.find((s) => s.file === file);
      if (item) item.role = role;
      else existing.sources.push({ file, role, locator });
    }
  }
}
