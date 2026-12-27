import type { SourceMapRead, SourceMapUnitEntry } from "./source-map.js";

export function sourceMapTargetKey(name: string) {
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .map((word) =>
      /^\d+$/u.test(word) ? word.replace(/^0+(?=\d)/u, "") : word,
    )
    .join(" ");
}

export function selectSourceMapTarget(
  map: Extract<SourceMapRead, { kind: "valid" }>,
  target: string,
) {
  const key = sourceMapTargetKey(target);
  const matches = (name: string) => sourceMapTargetKey(name) === key;
  const units = map.units.filter((entry) => matches(entry.unit));
  const sets = map.exerciseSets.filter((entry) => matches(entry.block));
  const tutorials = new Map<string, Set<SourceMapUnitEntry>>();
  for (const unit of map.units) {
    for (const tutorial of unit.source.tutorials) {
      if (typeof tutorial === "string" || !matches(tutorial.block)) continue;
      let coverage = tutorials.get(tutorial.block);
      if (!coverage) {
        coverage = new Set();
        tutorials.set(tutorial.block, coverage);
      }
      coverage.add(unit);
    }
  }
  if (units.length + sets.length + tutorials.size !== 1) return undefined;
  const [unit] = units;
  if (unit) {
    return {
      selection: { kind: "unit" as const, name: unit.unit },
      units,
      exerciseSets: [],
    };
  }
  const [set] = sets;
  if (set) {
    return {
      selection: { kind: "exercise-set" as const, name: set.block },
      units: map.units.filter((entry) => set.units.includes(entry.unit)),
      exerciseSets: sets,
    };
  }
  const tutorial = tutorials.entries().next().value;
  if (!tutorial) return undefined;
  const [name, coverage] = tutorial;
  return {
    selection: { kind: "tutorial" as const, name },
    units: [...coverage],
    exerciseSets: [],
  };
}
