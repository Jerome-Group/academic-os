import type { Inventory, InventoryEntry } from "../conformance/index.js";
import {
  readSourceMap,
  type SourceMapTutorialBlock,
  type SourceMapUnit,
} from "../conformance/source-map.js";
import type {
  DeclaredExerciseSetGap,
  DeclaredExerciseSourceAssessment,
  DeclaredTutorialGap,
  ExerciseSetAssessment,
  LearningMaterialsAssessment,
  LearningMaterialsUnit,
  MaterialCategory,
  MaterialReferenceAssessment,
  TutorialAssessment,
} from "./types.js";

export function assessLearningMaterials(
  sourceMap: string | undefined,
  inventory: Inventory,
): LearningMaterialsAssessment {
  const completeness = inventory.provenance?.completeness ?? "partial";
  const read = readSourceMap(sourceMap);
  if (read.kind === "invalid") {
    return emptyAssessment("invalid", completeness, [read.finding.evidence]);
  }
  const entries = new Map(
    inventory.entries.map((entry) => [entry.path, entry]),
  );
  const exerciseSets = read.exerciseSets.map(({ sources, ...scope }) => ({
    ...scope,
    sources: sources.map((source) =>
      assessDeclaredSource("exercise_sets", source, entries, completeness),
    ),
  }));
  const units = read.units.map(({ unit, source }) =>
    assessUnit(unit, source, entries, completeness, exerciseSets),
  );
  const references = [
    ...units.flatMap(unitReferences),
    ...exerciseSets.flatMap((set) => set.sources),
  ];
  const declaredTutorialGaps = units.flatMap(declaredGaps);
  const declaredExerciseSetGaps = exerciseSets.flatMap(
    ({ sources, ...scope }) =>
      sources.flatMap(
        ({ file, role, locator, declaredMissing }): DeclaredExerciseSetGap[] =>
          declaredMissing.length === 0
            ? []
            : [
                {
                  ...scope,
                  file,
                  role,
                  locator,
                  missing: [...declaredMissing],
                },
              ],
      ),
  );
  const declaredMissing = [
    ...declaredTutorialGaps,
    ...declaredExerciseSetGaps,
  ].reduce((total, gap) => total + gap.missing.length, 0);
  const missingFiles = uniquePaths(references, "missing");
  const nonFiles = uniquePaths(references, "not-file");
  const unavailableFiles = uniquePaths(references, "unavailable");
  const emptyUnits = units
    .filter(({ status }) => status === "empty")
    .map(({ unit }) => unit);
  const noUnits = units.length === 0;
  const hasGaps =
    noUnits ||
    missingFiles.length > 0 ||
    nonFiles.length > 0 ||
    declaredMissing > 0 ||
    emptyUnits.length > 0;
  const outcome =
    completeness === "partial" || unavailableFiles.length > 0
      ? "incomplete"
      : hasGaps
        ? "gaps"
        : "available";
  return {
    outcome,
    inventoryCompleteness: completeness,
    units,
    exerciseSets,
    missingFiles,
    nonFiles,
    unavailableFiles,
    declaredTutorialGaps,
    declaredExerciseSetGaps,
    emptyUnits,
    noUnits,
    problems: [],
    summary: {
      units: units.length,
      references: references.length,
      available: countAvailability(references, "available"),
      missing: countAvailability(references, "missing"),
      nonFiles: countAvailability(references, "not-file"),
      unavailable: countAvailability(references, "unavailable"),
      declaredMissing,
      emptyUnits: emptyUnits.length,
    },
  };
}

function assessUnit(
  unit: string,
  source: SourceMapUnit,
  entries: Map<string, InventoryEntry>,
  completeness: "complete" | "partial",
  exerciseSets: ExerciseSetAssessment[],
): LearningMaterialsUnit {
  const paths = (
    category: MaterialCategory,
    values: readonly string[] | undefined,
  ) =>
    (values ?? []).map((file) =>
      assessReference(category, file, entries, completeness),
    );
  const tutorials = source.tutorials.map((tutorial): TutorialAssessment => {
    if (typeof tutorial === "string") {
      return {
        kind: "file",
        source: assessReference("tutorials", tutorial, entries, completeness),
      };
    }
    return {
      kind: "block",
      block: tutorial.block,
      exercises: tutorial.exercises,
      sources: tutorial.sources.map((entry) =>
        assessDeclaredSource("tutorials", entry, entries, completeness),
      ),
    };
  });
  const assessed: LearningMaterialsUnit = {
    unit,
    topics: [...source.topics],
    ...(source.teaching_weeks === undefined
      ? {}
      : { teachingWeeks: [...source.teaching_weeks] }),
    lectures: paths("lectures", source.lectures),
    textbook: paths("textbook", source.textbook),
    tutorials,
    supplementaryMaterials: paths(
      "supplementary_materials",
      source.supplementary_materials,
    ),
    pastPapers: paths("past_papers", source.past_papers),
    practiceTests: paths("practice_tests", source.practice_tests),
    historicalReference: paths(
      "historical_reference",
      source.historical_reference,
    ),
    status: "available",
  };
  const sharedSources = exerciseSets
    .filter(({ units }) => units.includes(unit))
    .flatMap(({ sources }) => sources);
  const references = [...unitReferences(assessed), ...sharedSources];
  const hasDeclaredGaps =
    declaredGaps(assessed).length > 0 ||
    sharedSources.some(({ declaredMissing }) => declaredMissing.length > 0);
  assessed.status =
    references.length === 0
      ? "empty"
      : references.some(({ availability }) => availability === "unavailable")
        ? "unavailable"
        : references.some(({ availability }) => availability !== "available") ||
            hasDeclaredGaps
          ? "gaps"
          : "available";
  return assessed;
}

function assessDeclaredSource<Category extends "tutorials" | "exercise_sets">(
  category: Category,
  { file, locator, role, missing }: SourceMapTutorialBlock["sources"][number],
  entries: Map<string, InventoryEntry>,
  completeness: "complete" | "partial",
): DeclaredExerciseSourceAssessment<Category> {
  return {
    ...assessReference(category, file, entries, completeness),
    locator,
    role,
    declaredMissing: [...(missing ?? [])],
  };
}

function assessReference<Category extends MaterialCategory>(
  category: Category,
  file: string,
  entries: Map<string, InventoryEntry>,
  completeness: "complete" | "partial",
): MaterialReferenceAssessment & { category: Category } {
  const entry = entries.get(file);
  if (entry === undefined) {
    return {
      category,
      file,
      availability: completeness === "complete" ? "missing" : "unavailable",
    };
  }
  if (entry.kind === "file")
    return { category, file, availability: "available" };
  return {
    category,
    file,
    availability: "not-file",
    actualKind: entry.kind,
  };
}

function unitReferences(
  unit: LearningMaterialsUnit,
): MaterialReferenceAssessment[] {
  return [
    ...unit.lectures,
    ...unit.textbook,
    ...unit.tutorials.flatMap((tutorial) =>
      tutorial.kind === "file" ? [tutorial.source] : tutorial.sources,
    ),
    ...unit.supplementaryMaterials,
    ...unit.pastPapers,
    ...unit.practiceTests,
    ...unit.historicalReference,
  ];
}

function declaredGaps(unit: LearningMaterialsUnit): DeclaredTutorialGap[] {
  return unit.tutorials.flatMap((tutorial) =>
    tutorial.kind === "file"
      ? []
      : tutorial.sources.flatMap((source) =>
          source.declaredMissing.length === 0
            ? []
            : [
                {
                  unit: unit.unit,
                  block: tutorial.block,
                  file: source.file,
                  role: source.role,
                  missing: [...source.declaredMissing],
                },
              ],
        ),
  );
}

function uniquePaths(
  references: MaterialReferenceAssessment[],
  availability: MaterialReferenceAssessment["availability"],
): string[] {
  return [
    ...new Set(
      references
        .filter((reference) => reference.availability === availability)
        .map(({ file }) => file),
    ),
  ];
}

function countAvailability(
  references: MaterialReferenceAssessment[],
  availability: MaterialReferenceAssessment["availability"],
): number {
  return references.filter(
    (reference) => reference.availability === availability,
  ).length;
}

function emptyAssessment(
  outcome: "invalid",
  inventoryCompleteness: "complete" | "partial",
  problems: string[],
): LearningMaterialsAssessment {
  return {
    outcome,
    inventoryCompleteness,
    units: [],
    exerciseSets: [],
    missingFiles: [],
    nonFiles: [],
    unavailableFiles: [],
    declaredTutorialGaps: [],
    declaredExerciseSetGaps: [],
    emptyUnits: [],
    noUnits: false,
    problems,
    summary: {
      units: 0,
      references: 0,
      available: 0,
      missing: 0,
      nonFiles: 0,
      unavailable: 0,
      declaredMissing: 0,
      emptyUnits: 0,
    },
  };
}
