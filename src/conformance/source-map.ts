import { readControlDocument } from "./control-document.js";
import { controlFinding, failedControl } from "./control-finding.js";
import { writtenControlPaths } from "./control-paths.js";
import type { Finding } from "./types.js";
import { isRecord, nonEmptyString } from "./value-shape.js";

const sourceMapPath = writtenControlPaths.sourceMap;
const requiredUnitKeys = [
  "topics",
  "lectures",
  "textbook",
  "tutorials",
] as const;
const optionalPathKeys = [
  "supplementary_materials",
  "past_papers",
  "practice_tests",
  "historical_reference",
] as const;
const allowedUnitKeys = [
  ...requiredUnitKeys,
  ...optionalPathKeys,
  "teaching_weeks",
];

export interface SourceMapTutorialBlock {
  readonly block: string;
  readonly exercises: string;
  readonly sources: readonly {
    readonly file: string;
    readonly locator: string;
    readonly role: string;
    readonly missing?: readonly string[];
  }[];
}

export interface SourceMapExerciseSet extends SourceMapTutorialBlock {
  readonly units: readonly string[];
}

export interface SourceMapUnit {
  readonly topics: readonly string[];
  readonly lectures: readonly string[];
  readonly textbook: readonly string[];
  readonly tutorials: readonly (string | SourceMapTutorialBlock)[];
  readonly teaching_weeks?: readonly number[];
  readonly supplementary_materials?: readonly string[];
  readonly past_papers?: readonly string[];
  readonly practice_tests?: readonly string[];
  readonly historical_reference?: readonly string[];
}

export interface SourceMapUnitEntry {
  readonly unit: string;
  readonly source: SourceMapUnit;
}

export type SourceMapRead =
  | { readonly kind: "invalid"; readonly finding: Finding }
  | {
      readonly kind: "valid";
      readonly units: readonly SourceMapUnitEntry[];
      readonly exerciseSets: readonly SourceMapExerciseSet[];
      readonly finding: Finding;
    };

export function jsonSourceMapUnitOrder(
  record: Record<string, unknown>,
): readonly string[] | undefined {
  if (
    !Array.isArray(record.units) ||
    undeclaredFields(record, ["units", "exercise_sets"], "Source Map").length >
      0
  )
    return undefined;
  const units = new Set<string>();
  for (const entry of record.units) {
    if (
      !isRecord(entry) ||
      Object.keys(entry).length !== 2 ||
      typeof entry.unit !== "string" ||
      units.has(entry.unit) ||
      unitProblems(entry.unit, entry.source).length > 0
    )
      return undefined;
    units.add(entry.unit);
  }
  const order = [...units];
  return exerciseSetProblems(record.exercise_sets, order).length === 0
    ? order
    : undefined;
}

export function readSourceMap(source: string | undefined): SourceMapRead {
  const invalid = (problems: string[]): SourceMapRead => ({
    kind: "invalid",
    finding: failedControl("MF-LEARNING-002", sourceMapPath, problems),
  });
  if (source === undefined) {
    return invalid([`No readable control exists at ${sourceMapPath}.`]);
  }
  const parsed = readControlDocument(source, (value, entriesOf) => {
    if (!isRecord(value) || !isRecord(value.units))
      return {
        problems: ["Source Map requires a units mapping, empty at seed."],
      };
    const problems = [
      ...undeclaredFields(value, ["units", "exercise_sets"], "Source Map"),
      ...exerciseSetProblems(value.exercise_sets, Object.keys(value.units)),
      ...Object.entries(value.units).flatMap(([key, unit]) =>
        unitProblems(key, unit),
      ),
    ];
    if (problems.length > 0) return { problems };
    const units = entriesOf(value.units).map(([unit, source]) => ({
      unit,
      source,
    })) as readonly SourceMapUnitEntry[];
    return {
      value: {
        units,
        exerciseSets: (value.exercise_sets ??
          []) as readonly SourceMapExerciseSet[],
      },
    };
  });
  if ("problems" in parsed) {
    return invalid(parsed.problems);
  }
  const { units, exerciseSets } = parsed.value;
  return {
    kind: "valid",
    units,
    exerciseSets,
    finding: controlFinding(
      "MF-LEARNING-002",
      sourceMapPath,
      "pass",
      `Source Map declares ${units.length} Lecture-unit${units.length === 1 ? "" : "s"}.`,
      "Every declared unit carries the four sequences the workspace reads it for.",
    ),
  };
}

function unitProblems(key: string, unit: unknown): string[] {
  if (key.trim() === "") return ["A unit key is empty."];
  const unitName = `Unit ${JSON.stringify(key)}`;
  if (!isRecord(unit)) return [`${unitName} is not a mapping.`];
  return [
    ...undeclaredFields(unit, allowedUnitKeys, unitName),
    ...requiredUnitKeys.flatMap((unitKey) => {
      const entries = unit[unitKey];
      if (!Array.isArray(entries)) {
        return [`${unitName} requires ${unitKey} as a sequence.`];
      }
      return entries.flatMap((entry, index) => {
        if (unitKey === "tutorials") {
          return tutorialProblems(
            entry,
            `${unitName} tutorials entry ${index + 1}`,
          );
        }
        if (!nonEmptyString(entry)) {
          return [`${unitName} has an empty ${unitKey} entry.`];
        }
        return unitKey !== "topics" && !isModuleRelative(entry)
          ? [
              `${unitName} lists ${unitKey} entry ${JSON.stringify(entry)}, which is not module-relative.`,
            ]
          : [];
      });
    }),
    ...optionalPathKeys.flatMap((pathKey) =>
      unit[pathKey] === undefined
        ? []
        : pathSequenceProblems(unit[pathKey], `${unitName} ${pathKey}`),
    ),
    ...teachingWeekProblems(unit.teaching_weeks, unitName),
  ];
}

function pathSequenceProblems(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) return [`${name} must be a sequence.`];
  return value.flatMap((entry) =>
    nonEmptyString(entry) && isModuleRelative(entry)
      ? []
      : [`${name} entries must be non-empty module-relative paths.`],
  );
}

function teachingWeekProblems(value: unknown, unitName: string): string[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((week) => !Number.isInteger(week) || Number(week) < 1) ||
    new Set(value).size !== value.length
  ) {
    return [
      `${unitName} teaching_weeks must be a non-empty sequence of unique positive integers.`,
    ];
  }
  return [];
}

function tutorialProblems(
  entry: unknown,
  name: string,
  extraFields: string[] = [],
): string[] {
  if (nonEmptyString(entry)) {
    return isModuleRelative(entry)
      ? []
      : [`${name} ${JSON.stringify(entry)} is not module-relative.`];
  }
  if (!isRecord(entry))
    return [`${name} is neither a path nor a tutorial block.`];
  const problems = undeclaredFields(
    entry,
    ["block", "exercises", "sources", ...extraFields],
    name,
  );
  if (!nonEmptyString(entry.block))
    problems.push(`${name} requires a non-empty block.`);
  if (!nonEmptyString(entry.exercises)) {
    problems.push(`${name} requires a non-empty exercises locator.`);
  }
  if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
    problems.push(`${name} requires a non-empty sources sequence.`);
  } else {
    for (const [index, source] of entry.sources.entries()) {
      problems.push(
        ...tutorialSourceProblems(source, `${name} source ${index + 1}`),
      );
    }
  }
  return problems;
}

function exerciseSetProblems(value: unknown, units: string[]): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return ["exercise_sets must be a sequence."];
  const names = new Set<string>();
  return value.flatMap((entry, index) => {
    const name = `Exercise set ${index + 1}`;
    const problems = tutorialProblems(entry, name, ["units"]);
    if (!isRecord(entry)) return [...problems, `${name} must be a mapping.`];
    if (!nonEmptyStringList(entry.units))
      problems.push(`${name} requires non-empty units.`);
    else {
      const scope = entry.units as string[];
      if (
        new Set(scope).size !== scope.length ||
        scope.some((unit) => !units.includes(unit))
      )
        problems.push(
          `${name} units must be unique existing Lecture-unit keys.`,
        );
    }
    if (Array.isArray(entry.sources)) {
      for (const source of entry.sources) {
        if (
          isRecord(source) &&
          typeof source.file === "string" &&
          !isCanonicalModuleRelative(source.file)
        )
          problems.push(
            `${name} sources require canonical module-relative paths.`,
          );
      }
    }
    if (typeof entry.block === "string") {
      if (
        [".", "..", "records"].includes(entry.block) ||
        /[\\/]/u.test(entry.block) ||
        [...entry.block].some((character) => character.charCodeAt(0) < 32)
      )
        problems.push(`${name} block must be a safe workspace folder name.`);
      if (names.has(entry.block))
        problems.push(`${name} block must be unique.`);
      names.add(entry.block);
    }
    return problems;
  });
}

function tutorialSourceProblems(source: unknown, name: string): string[] {
  if (!isRecord(source)) return [`${name} is not a mapping.`];
  const problems = undeclaredFields(
    source,
    ["file", "locator", "role", "missing"],
    name,
  );
  if (!nonEmptyString(source.file) || !isModuleRelative(source.file)) {
    problems.push(`${name} file must be a non-empty module-relative path.`);
  }
  if (!nonEmptyString(source.locator))
    problems.push(`${name} requires a non-empty locator.`);
  if (!nonEmptyString(source.role))
    problems.push(`${name} requires a non-empty role.`);
  if (source.missing !== undefined && !nonEmptyStringList(source.missing)) {
    problems.push(
      `${name} missing must be a non-empty sequence of non-empty descriptions.`,
    );
  }
  return problems;
}

function undeclaredFields(
  value: Record<string, unknown>,
  allowed: string[],
  name: string,
): string[] {
  return Object.keys(value)
    .filter((field) => !allowed.includes(field))
    .map((field) => `${name} has unknown field ${JSON.stringify(field)}.`);
}

function nonEmptyStringList(value: unknown): boolean {
  return (
    Array.isArray(value) && value.length > 0 && value.every(nonEmptyString)
  );
}

function isModuleRelative(path: string): boolean {
  return !path.startsWith("/") && !path.split("/").includes("..");
}

function isCanonicalModuleRelative(path: string): boolean {
  return (
    isModuleRelative(path) &&
    !path.includes("\\") &&
    !path.split("/").some((part) => part === "." || part === "")
  );
}
