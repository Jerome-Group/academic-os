import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, opendir, realpath } from "node:fs/promises";
import { extname, join, posix } from "node:path";

import { readControlDocument } from "../conformance/control-document.js";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import {
  firstDirectTableRows,
  sectionBody,
} from "../conformance/markdown-control-helpers.js";
import {
  readSourceMap,
  type SourceMapUnitEntry,
} from "../conformance/source-map.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { validateProfile } from "../conformance/validate-profile.js";
import { isRecord } from "../conformance/value-shape.js";
import { readCheatsheetModuleText } from "./exact-text.js";
import { resolveModuleFile } from "./module-path.js";

export interface CheatsheetCandidate {
  unit: string;
  topics: string[];
  path: string;
  locator: string;
  role: string;
  missing: string[];
  availability: "observed" | "unavailable";
  sourceUse?: {
    sourceId: string;
    artifactId: string;
    unitId: string;
    tutorialBlockId?: string;
  };
  sha256?: string;
  reason?: string;
}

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
  const { selectedControl, selectedControlEvidence } = await import(
    "../mounted/read-selected-control.js"
  );
  const { readMountedRecordSelection } = await import(
    "../mounted/read-mounted-record-selection.js"
  );
  const selection = await readMountedRecordSelection(
    input.moduleRoot,
    input.moduleCode,
  );
  if (selection.kind === "canonical") {
    const requested = input.assessment.trim().toLowerCase();
    if (requested === "") throw new Error("An assessment name is required.");
    const { readCanonicalPreparation } = await import("./prepare-canonical.js");
    const { moduleControlPaths } = await import(
      "../conformance/control-paths.js"
    );
    const { candidates, unresolved, ...context } =
      await readCanonicalPreparation(input, selection, requested);
    const observed = await observeSources(input.moduleRoot, candidates, [
      ...context.controls.map(({ path }) => path),
      ...Object.values(moduleControlPaths),
    ]);
    const current = await readMountedRecordSelection(
      input.moduleRoot,
      input.moduleCode,
    );
    if (
      current.kind !== "canonical" ||
      current.headSha256 !== selection.headSha256
    )
      throw new Error("Module record authority changed during observation.");
    const remaining = [...unresolved, ...observed.unresolved];
    return {
      status: remaining.length > 0 ? "needs-choice" : "context-discovered",
      ...context,
      assessmentRequest: input.assessment,
      candidates,
      inventory: observed.inventory,
      unresolved: remaining,
      limits: [...preparationLimits],
    };
  }
  const selected = selection.kind === "selected" ? selection : undefined;
  const paths = {
    profile: "00 Module Admin/00 Module Profile.md",
    definition: "00 Module Admin/10 Module Definition.yaml",
    sourceMap: "00 Module Admin/40 Source Map.yaml",
  };
  const controls = await Promise.all(
    Object.entries(paths).map(async ([kind, path]) => ({
      kind,
      path,
      ...(selected && (kind === "definition" || kind === "sourceMap")
        ? selectedControl(
            selected,
            kind === "definition" ? "definition" : "source-map",
          )
        : await readCheatsheetModuleText(input.moduleRoot, path)),
    })),
  );
  const profile = controls.find(({ kind }) => kind === "profile")?.text ?? "";
  const definition = readControlDocument(
    controls.find(({ kind }) => kind === "definition")?.text ?? "",
  );
  const identity =
    "value" in definition && isRecord(definition.value)
      ? readDefinitionIdentity(definition.value)
      : undefined;
  if (identity?.code !== input.moduleCode)
    throw new Error("Requested module disagrees with Definition identity.");
  const definitionValidation = validateDefinition(
    controls.find(({ kind }) => kind === "definition")?.text,
    input.moduleCode,
    `S${identity.semester}`,
  );
  const controlFindings = [
    ...definitionValidation.findings,
    ...validateProfile(profile, identity, definitionValidation.importerRoots),
  ];
  const sourceMap =
    controls.find(({ kind }) => kind === "sourceMap")?.text ?? "";
  const read = readSourceMap(sourceMap);
  if (read.kind === "invalid") throw new Error(read.finding.evidence);
  const units = selected
    ? selected.unitOrder.flatMap((unit) =>
        read.units.filter((entry) => entry.unit === unit),
      )
    : read.units;
  const candidates = units.flatMap(declaredCandidates);
  const observed = await observeSources(
    input.moduleRoot,
    candidates,
    Object.values(paths),
  );
  const rows = firstDirectTableRows(
    sectionBody(profile, "Assessment Structure"),
  );
  const header = rows[0] ?? [];
  const component = header.indexOf("Component");
  const requested = input.assessment.trim().toLowerCase();
  if (requested === "") throw new Error("An assessment name is required.");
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
  const unresolved = [
    ...controlFindings
      .filter(({ status }) => status !== "pass" && status !== "not-applicable")
      .map(({ ruleId, evidence }) => `${ruleId}: ${evidence}`),
    ...(assessments.length === 1
      ? []
      : [
          `Assessment request matches ${assessments.length} Profile rows; select the assessment.`,
        ]),
    ...(assessments.some((row) =>
      Object.values(row).some((cell) => /\bunknown\b/iu.test(cell)),
    )
      ? [
          "Assessment has explicit unknown facts; resolve those affecting scope or exam constraints.",
        ]
      : []),
    ...observed.unresolved,
  ];
  return {
    status: unresolved.length > 0 ? "needs-choice" : "context-discovered",
    module: identity,
    ...(selected
      ? { selectedControls: selectedControlEvidence(selected) }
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
    unresolved,
    limits: [...preparationLimits],
  };
}

const preparationLimits = [
  "Mapped file digests prove local availability. The module inventory supplies additional paths for source selection; it does not establish scope, authority, pairing, or upstream completeness.",
  "Read cited assessment evidence to establish page, font, permitted-content and exam constraints; mathematical and visual review remain semantic work.",
];

async function observeSources(
  moduleRoot: string,
  candidates: CheatsheetCandidate[],
  controlPaths: string[],
) {
  const digests = new Map<string, string>();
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
    ...(candidates.some(({ availability }) => availability === "unavailable")
      ? [
          "Some mapped sources are unreadable; resolve required-source gaps before authoring.",
        ]
      : []),
  ];
  return { inventory, unresolved };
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
