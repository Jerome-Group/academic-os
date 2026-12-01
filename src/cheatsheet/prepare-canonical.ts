import { moduleHeadPath } from "../controls/authority-paths.js";
import type {
  ModuleDataControl,
  SourceUse,
} from "../controls/generated/module-data-1.js";
import type { ControlRead } from "../controls/types.js";
import { inventoryDirectory } from "../mounted/inventory-mounted-module.js";
import { readModuleControlView } from "../mounted/read-module-control-view.js";
import type { CheatsheetCandidate } from "./prepare.js";

export async function readCanonicalPreparation(
  input: { moduleRoot: string; moduleCode: string },
  selection: { headSha256: string | null },
  requested: string,
) {
  const { read } = await readModuleControlView(input.moduleRoot, {
    moduleCode: input.moduleCode,
    entries: await inventoryDirectory(input.moduleRoot),
  });
  const head = read.evidence.find(({ path }) => path === moduleHeadPath);
  if (read.kind !== "canonical")
    throw new Error(
      `Cannot prepare from canonical controls. ${read.diagnostics
        .map(({ code, path, message }) => `${code} at ${path}: ${message}`)
        .join(" ")}`.trim(),
    );
  if (!head || head.sha256 !== selection.headSha256)
    throw new Error("Module record authority changed during observation.");
  if (read.coverage !== "validated-module-data")
    throw new Error(
      "Cheatsheet preparation requires a complete canonical Module control generation.",
    );

  const definition = moduleData(read, "definition");
  const profile = moduleData(read, "profile");
  const sourceMap = moduleData(read, "source-map");
  const { artifacts } = moduleData(read, "artifacts");
  const identity = read.controls.find(({ value }) => !("role" in value))?.value;
  if (!identity || "role" in identity)
    throw new Error("Canonical Module identity is missing.");
  const { academicYear, semester } = definition.offering;
  const generation = read.shape.head.generation;
  const canonicalControls = {
    headPath: head.path,
    headSha256: head.sha256,
    generationId: generation.id,
    generationPath: generation.file,
    generationSha256: generation.byteSha256,
    contractVersion: read.shape.head.contractVersion,
  };
  const byPath = new Map(read.evidence.map((file) => [file.path, file]));
  const controls = [
    head.path,
    generation.file,
    ...read.controls.map(({ path }) => path),
  ].map((path) => {
    const file = byPath.get(path);
    if (!file)
      throw new Error(`Canonical control evidence is missing at ${path}.`);
    return { path, sha256: file.sha256 };
  });
  const name = ({ label }: { label: string }) => label.trim().toLowerCase();
  const exact = profile.assessments.filter((fact) => name(fact) === requested);
  const assessments =
    exact.length > 0
      ? exact
      : profile.assessments.filter((fact) => name(fact).includes(requested));
  const artifactPaths = new Map(artifacts.map(({ id, path }) => [id, path]));
  const candidates = sourceMap.units.flatMap((unit) => {
    const topics = unit.topics.map(({ title }) => title);
    function candidate(
      use: SourceUse,
      missing: string[] = [],
      tutorialBlockId?: string,
    ): CheatsheetCandidate {
      const path = artifactPaths.get(use.artifact.id);
      if (path === undefined)
        throw new Error(
          `Canonical Source Map artifact is missing: ${use.artifact.id}.`,
        );
      return {
        unit: unit.label,
        topics,
        path,
        locator: use.locator,
        role: use.role,
        missing,
        availability: "unavailable",
        sourceUse: {
          sourceId: use.source.id,
          artifactId: use.artifact.id,
          unitId: unit.id,
          ...(tutorialBlockId === undefined ? {} : { tutorialBlockId }),
        },
      };
    }
    return [
      ...unit.lectures.map((use) => candidate(use)),
      ...unit.textbook.map((use) => candidate(use)),
      ...unit.tutorials.flatMap((block) => {
        const missing = block.missing.map(
          ({ role, reason }) => `${role}: ${reason}`,
        );
        return block.sources.map((use) => candidate(use, missing, block.id));
      }),
      ...unit.supplementary.map((use) => candidate(use)),
    ];
  });
  const unresolved = [
    ...(academicYear.kind !== "known" || semester.kind !== "known"
      ? ["Canonical offering has unresolved academic year or semester."]
      : []),
    ...(assessments.length === 1
      ? []
      : [
          `Assessment request matches ${assessments.length} Profile entries; select the assessment.`,
        ]),
    ...(assessments.some(({ weight, timing, coverage }) =>
      [weight, timing, coverage].some(({ kind }) => kind !== "known"),
    )
      ? [
          "Assessment has explicit unknown or disputed facts; resolve those affecting scope or exam constraints.",
        ]
      : []),
    ...(sourceMap.availability.kind === "unknown"
      ? [
          `Canonical Source Map availability is unknown: ${sourceMap.availability.reason}`,
        ]
      : []),
  ];
  return {
    module: {
      code: identity.moduleCode,
      title: identity.title,
      academicYear: academicYear.kind === "known" ? academicYear.value : null,
      semester: semester.kind === "known" ? semester.value : null,
    },
    canonicalControls,
    assessments,
    controlFindings: read.diagnostics,
    controls,
    context: {
      scope: profile.scope,
      sourceAuthority: profile.sourceAuthority,
      knownGaps: profile.gaps,
    },
    candidates,
    unresolved,
  };
}

function moduleData<Role extends ModuleDataControl["role"]>(
  read: Extract<ControlRead, { kind: "canonical" }>,
  role: Role,
): Extract<ModuleDataControl, { role: Role }> {
  const values = read.controls.map(({ value }) => value);
  const value = values.find(
    (value): value is Extract<ModuleDataControl, { role: Role }> =>
      "role" in value && value.schemaVersion === 1 && value.role === role,
  );
  if (!value) throw new Error(`Canonical ${role} control is missing.`);
  return value;
}
