import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, opendir, realpath } from "node:fs/promises";
import { extname, join, posix } from "node:path";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import {
  firstDirectTableRows,
  sectionBody,
} from "../conformance/markdown-control-helpers.js";
import {
  readSourceMap,
  type SourceMapExerciseSet,
  type SourceMapUnitEntry,
} from "../conformance/source-map.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { validateProfile } from "../conformance/validate-profile.js";
import { isRecord } from "../conformance/value-shape.js";
import { sittingYear } from "../contract/academic-name.js";
import { readModuleRecord } from "../controls/strict-json.js";
import { readCheatsheetModuleText } from "./exact-text.js";
import { resolveModuleFile } from "./module-path.js";

export type CheatsheetCandidate = (
  | { unit: string; exerciseSet?: never }
  | { unit?: never; exerciseSet: Omit<SourceMapExerciseSet, "sources"> }
) & {
  topics: string[];
  path: string;
  locator: string;
  role: string;
  missing: string[];
  availability: "observed" | "unavailable";
  historicalReference?: true;
  sha256?: string;
  reason?: string;
};

const sourceExtensions = new Set([
  ".csv",
  ".doc",
  ".docx",
  ".gdoc",
  ".gslides",
  ".heic",
  ".html",
  ".ipynb",
  ".jpeg",
  ".jpg",
  ".key",
  ".md",
  ".odp",
  ".odt",
  ".pdf",
  ".png",
  ".ppt",
  ".pptx",
  ".tex",
  ".txt",
  ".url",
  ".webloc",
  ".xlsx",
  ".zip",
]);

async function inventorySources(moduleRoot: string, mapped: Set<string>) {
  const root = await realpath(moduleRoot);
  const unmappedFiles: string[] = [];
  const gaps: string[] = [];
  async function visit(relativePath: string): Promise<void> {
    const path = join(root, relativePath);
    try {
      if (!(await lstat(path)).isDirectory()) {
        gaps.push(relativePath);
        return;
      }
      for await (const entry of await opendir(path)) {
        if (entry.name.startsWith(".")) continue;
        const relative = posix.join(relativePath, entry.name);
        if (relative === "70 Learning/templates") continue;
        if (entry.isDirectory()) await visit(relative);
        else if (entry.isSymbolicLink()) gaps.push(relative);
        else if (
          entry.isFile() &&
          !mapped.has(relative) &&
          sourceExtensions.has(extname(entry.name).toLowerCase())
        ) {
          unmappedFiles.push(relative);
        }
      }
    } catch {
      gaps.push(relativePath || ".");
    }
  }
  await visit("");
  return { unmappedFiles: unmappedFiles.sort(), gaps: gaps.sort() };
}

/** Read-only context evidence; the pinned procedure decides relevance and authority. */
export async function prepareCheatsheet(input: {
  moduleRoot: string;
  moduleCode: string;
  assessment: string;
}) {
  const requested = input.assessment.trim().toLowerCase();
  if (requested === "") throw new Error("An assessment name is required.");
  const readControl = async (path: string) => ({
    path,
    ...(await readCheatsheetModuleText(input.moduleRoot, path)),
  });
  const [profileControl, definitionControl, sourceMapControl] =
    await Promise.all([
      readControl(moduleControlPaths.profile),
      readControl(moduleControlPaths.definition),
      readControl(moduleControlPaths.sourceMap),
    ]);
  const controls = [profileControl, definitionControl, sourceMapControl];
  const profile = profileControl.text;
  const definition = readModuleRecord(definitionControl.text);
  if ("problems" in definition)
    throw new Error(
      `Invalid Module Definition. ${definition.problems.join(" ")}`,
    );
  const identity = isRecord(definition.value)
    ? readDefinitionIdentity(definition.value)
    : undefined;
  if (identity?.code !== input.moduleCode)
    throw new Error("Requested module disagrees with Definition identity.");
  const definitionValidation = validateDefinition(
    definitionControl.text,
    input.moduleCode,
    `S${identity.semester}`,
  );
  const controlFindings = [
    ...definitionValidation.findings,
    ...validateProfile(profile, identity),
  ];
  const map = readSourceMap(sourceMapControl.text);
  if (map.kind === "invalid") throw new Error(map.finding.evidence);
  const unitTopics = new Map(
    map.units.map(({ unit, source }) => [unit, source.topics]),
  );
  const candidates = [
    ...map.units.flatMap(declaredCandidates),
    ...map.exerciseSets.flatMap(({ sources, ...exerciseSet }) => {
      const topics = [
        ...new Set(
          exerciseSet.units.flatMap((unit) => unitTopics.get(unit) ?? []),
        ),
      ];
      return sources.map(
        ({ file, locator, role, missing }): CheatsheetCandidate => ({
          exerciseSet,
          topics,
          path: file,
          locator,
          role,
          missing: [...(missing ?? [])],
          availability: "unavailable",
        }),
      );
    }),
  ];
  const observed = await observeSources(
    input.moduleRoot,
    candidates,
    Object.values(moduleControlPaths),
  );
  for (const { path, sha256 } of controls) {
    if ((await readControl(path)).sha256 !== sha256)
      throw new Error(`Control changed during preparation: ${path}.`);
  }
  const rows = firstDirectTableRows(
    sectionBody(profile, "Assessment Structure"),
  );
  const header = rows[0] ?? [];
  const component = header.indexOf("Component");
  const componentName = (row: string[]) =>
    (row[component] ?? "").trim().toLowerCase();
  const exactMatches = rows
    .slice(2)
    .filter((row) => componentName(row) === requested);
  const assessments = (
    exactMatches.length > 0
      ? exactMatches
      : rows.slice(2).filter((row) => componentName(row).includes(requested))
  ).map((row) =>
    Object.fromEntries(header.map((key, index) => [key, row[index] ?? ""])),
  );
  const unknownAssessmentFields = new Set(
    assessments.flatMap((row) =>
      Object.entries(row)
        .filter(
          ([field, cell]) =>
            /\bunknown\b/iu.test(cell) &&
            !(field === "Weight" && /^unknown$/iu.test(cell.trim())),
        )
        .map(([field]) => field),
    ),
  );
  const unresolved = [
    ...controlFindings
      .filter(({ status }) => status !== "pass" && status !== "not-applicable")
      .map(({ ruleId, evidence }) => `${ruleId}: ${evidence}`),
    ...(assessments.length === 1
      ? []
      : [
          `Assessment request matches ${assessments.length} Profile rows; select the assessment.`,
        ]),
    ...(unknownAssessmentFields.size > 0
      ? [
          `Assessment has unknown facts in ${[...unknownAssessmentFields].join(", ")}; resolve those affecting scope or exam constraints.`,
        ]
      : []),
    ...observed.unresolved,
  ];
  return {
    status: unresolved.length > 0 ? "needs-choice" : "context-discovered",
    unresolved,
    advisories: [
      ...(assessments.some(({ Weight }) =>
        /^unknown$/iu.test(Weight?.trim() ?? ""),
      )
        ? ["Assessment Weight is unknown."]
        : []),
      ...observed.advisories,
    ],
    module: identity,
    ...(definitionValidation.findings.every(({ status }) => status === "pass")
      ? { offeringYear: sittingYear(identity) }
      : {}),
    assessmentRequest: input.assessment,
    assessments,
    controlFindings,
    controls: controls.map(({ path, sha256 }) => ({
      path,
      sha256,
    })),
    context: {
      scope: sectionBody(profile, "Scope"),
      sourceAuthority: sectionBody(profile, "Source Authority"),
      knownGaps: sectionBody(profile, "Known Gaps"),
    },
    candidates,
    inventory: observed.inventory,
    limits: [...preparationLimits],
  };
}

const preparationLimits = [
  "Mapped file digests prove local availability. Additional inventory paths carry no established scope, authority, pairing, or upstream completeness.",
  "Apply the pinned procedure's solution-access rules to all candidates and inventory paths.",
  "Read cited assessment evidence to establish page, font, permitted-content and exam constraints; mathematical and visual review remain semantic work.",
];

async function observeSources(
  moduleRoot: string,
  candidates: CheatsheetCandidate[],
  controlPaths: string[],
) {
  const digests = new Map<string, string>();
  const nonHistoricalPaths = new Set(
    candidates
      .filter(({ historicalReference }) => !historicalReference)
      .map(({ path }) => path),
  );
  const unavailable = new Set<string>();
  const historicalGaps = new Set<string>();
  for (const candidate of candidates) {
    try {
      let digest = digests.get(candidate.path);
      if (digest === undefined) {
        const hash = createHash("sha256");
        const path = await resolveModuleFile(moduleRoot, candidate.path);
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        digest = hash.digest("hex");
        digests.set(candidate.path, digest);
      }
      candidate.sha256 = digest;
      candidate.availability = "observed";
    } catch (error) {
      candidate.reason = error instanceof Error ? error.message : String(error);
      if (
        candidate.historicalReference &&
        !nonHistoricalPaths.has(candidate.path) &&
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENOENT" ||
          error.code === "EACCES" ||
          error.code === "EPERM")
      ) {
        historicalGaps.add(candidate.path);
      } else {
        unavailable.add(candidate.path);
      }
    }
  }
  const inventory = await inventorySources(
    moduleRoot,
    new Set([...candidates.map(({ path }) => path), ...controlPaths]),
  );
  const unresolved = [
    ...(candidates.length === 0
      ? ["Source Map has no candidate sources."]
      : []),
    ...[...unavailable].map(
      (path) =>
        `Mapped source unavailable: ${path}. Resolve if required for the assessment.`,
    ),
    ...(unavailable.size === 0 && historicalGaps.size > 0 && digests.size === 0
      ? ["Source Map has no readable candidate sources."]
      : []),
  ];
  const advisories = [...historicalGaps].map(
    (path) => `Historical reference unavailable: ${path}.`,
  );
  return { inventory, unresolved, advisories };
}

function declaredCandidates({
  unit,
  source,
}: SourceMapUnitEntry): CheatsheetCandidate[] {
  const candidate = {
    unit,
    topics: [...source.topics],
    availability: "unavailable" as const,
  };
  return Object.keys(source).flatMap((role): CheatsheetCandidate[] => {
    switch (role) {
      case "lectures":
      case "textbook":
      case "supplementary_materials":
      case "past_papers":
      case "practice_tests":
      case "historical_reference":
        return (source[role] ?? []).map((path) => ({
          ...candidate,
          path,
          locator: "whole file",
          role,
          missing: [],
          ...(role === "historical_reference"
            ? { historicalReference: true }
            : {}),
        }));
      case "tutorials":
        return source.tutorials.flatMap((tutorial) =>
          typeof tutorial === "string"
            ? [
                {
                  ...candidate,
                  path: tutorial,
                  locator: "whole file",
                  role,
                  missing: [],
                },
              ]
            : tutorial.sources.map((entry) => ({
                ...candidate,
                path: entry.file,
                locator: entry.locator,
                role: entry.role,
                missing: [...(entry.missing ?? [])],
              })),
        );
      default:
        return [];
    }
  });
}
