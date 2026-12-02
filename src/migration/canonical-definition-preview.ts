import { writtenControlPaths } from "../conformance/control-paths.js";
import {
  readDefinitionIdentity,
  validateArchivedDefinitionShape,
} from "../conformance/definition-shape.js";
import { isRecord } from "../conformance/value-shape.js";
import { digest, sha256 } from "../controls/canonical-json.js";
import type {
  BooleanClaim,
  DefinitionControl,
  Evidence,
  EvidenceReferences,
} from "../controls/generated/module-data-1.js";
import { recordAuthorityPaths } from "../controls/record-selection.js";
import {
  moduleDataSchemaId,
  validateIdentity,
  validateModuleData,
  validateModuleJsonRecord,
} from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import type { ControlObservation } from "../controls/types.js";
import { projectModuleRecord } from "./module-records.js";

const sourcePath = writtenControlPaths.definition;
const competingPaths = [
  ...recordAuthorityPaths,
  sourcePath.replace(/\.yaml$/u, ".json"),
];
export const canonicalDefinitionPreviewPaths = [sourcePath, ...competingPaths];

type Refusal =
  | "competing-definition-authority"
  | "definition-source-unavailable"
  | "definition-source-digest-mismatch"
  | "invalid-definition"
  | "invalid-module-identity"
  | "module-identity-mismatch"
  | "unsupported-definition";

export function projectCanonicalDefinition(input: {
  module: string;
  files: readonly ControlObservation[];
  expectedSourceSha256: string;
  identityBytes: Uint8Array;
}) {
  const base = {
    schemaVersion: 1,
    module: input.module,
    authority: "unadmitted",
    effects: [],
  } as const;
  const refuse = (code: Refusal) =>
    ({ ...base, outcome: "refused", code }) as const;
  if (input.files.some(({ path }) => competingPaths.includes(path)))
    return refuse("competing-definition-authority");
  const sources = input.files.filter(({ path }) => path === sourcePath);
  const source = sources[0];
  if (sources.length !== 1 || source?.kind !== "file")
    return refuse("definition-source-unavailable");
  const sourceSha256 = sha256(source.bytes);
  if (sourceSha256 !== input.expectedSourceSha256)
    return refuse("definition-source-digest-mismatch");

  const identity = readStrictJson(input.identityBytes, "Module identity");
  if (identity.kind !== "read" || !validateIdentity(identity.value))
    return refuse("invalid-module-identity");
  const projected = projectModuleRecord(
    "definition",
    input.module,
    source.bytes,
  );
  if (projected.outcome === "refused") return refuse("invalid-definition");
  const legacy = readStrictJson(projected.bytes, source.path);
  if (legacy.kind !== "read" || !validateModuleJsonRecord(legacy.value))
    return refuse("invalid-definition");
  const record = legacy.value.record;
  const declared = readDefinitionIdentity(record);
  const contractVersion = record.contract_version;
  if (
    typeof contractVersion !== "number" ||
    declared === undefined ||
    validateArchivedDefinitionShape(record, declared).length
  )
    return refuse("invalid-definition");
  if (
    identity.value.moduleCode !== input.module ||
    declared.code !== identity.value.moduleCode ||
    declared.title !== identity.value.title
  )
    return refuse("module-identity-mismatch");

  const evidenceId = `evidence:legacy-definition-${sourceSha256}`;
  const evidence: EvidenceReferences = [{ kind: "evidence", id: evidenceId }];
  const material = projectFields(record, evidence);
  if (material === undefined) return refuse("unsupported-definition");
  const definition: DefinitionControl = {
    $schema: moduleDataSchemaId,
    schemaVersion: 1,
    module: identity.value.module,
    moduleCode: identity.value.moduleCode,
    role: "definition",
    ...material.definition,
  };
  if (!validateModuleData(definition)) return refuse("unsupported-definition");
  const retainedOriginal: Evidence = {
    id: evidenceId,
    locator: {
      kind: "retained-original",
      path: `.academic-os/retained-inputs/${sourceSha256}`,
      byteLength: source.bytes.byteLength,
      byteSha256: sourceSha256,
    },
    citation: "Exact legacy Module Definition bytes",
    content: { kind: "known", value: sourceSha256, evidence },
    checked: {
      kind: "unknown",
      reason: "The archive bytes do not establish an observation date.",
      evidence: [],
    },
  };
  if (
    !validateModuleData({
      $schema: moduleDataSchemaId,
      schemaVersion: 1,
      module: definition.module,
      moduleCode: definition.moduleCode,
      role: "evidence",
      entries: [retainedOriginal],
    })
  )
    return refuse("unsupported-definition");
  return {
    ...base,
    outcome: "projected",
    source: {
      path: source.path,
      sha256: sourceSha256,
      byteLength: source.bytes.byteLength,
      contractVersion,
      hasComments: projected.sourceHasComments,
    },
    identity: identity.value,
    identitySha256: sha256(input.identityBytes),
    definition,
    definitionSha256: digest(definition),
    proposedRetainedOriginal: retainedOriginal,
    unresolvedCitations: material.citations,
    unresolvedCitationLinks: material.citationLinks,
  } as const;
}

function projectFields(
  record: Record<string, unknown>,
  evidence: EvidenceReferences,
) {
  const offering = mapping(record.offering);
  const structure = mapping(record.structure);
  const assessments = mapping(structure.assessments);
  const tutorial = mapping(structure.tutorials);
  const importers = entries(mapping(record.sources).ntulearn);
  const categories = entries(structure.resource_categories);
  const exceptions = entries(record.exceptions);
  const academicYear = offering.academic_year;
  const semester = offering.semester;
  const status = offering.status;
  if (
    typeof academicYear !== "string" ||
    (semester !== 1 && semester !== 2) ||
    (status !== "past" && status !== "active" && status !== "future")
  )
    return undefined;

  const citationLinks: { field: string; ids: string[] }[] = [];
  const cite = (field: string, value: Record<string, unknown>) => {
    if (value.evidence === undefined) return;
    if (!strings(value.evidence))
      throw new Error("Invalid legacy citation references.");
    citationLinks.push({ field, ids: value.evidence });
  };
  const known = <T>(value: T) => ({ kind: "known", value, evidence }) as const;
  const missing = () => ({
    kind: "unknown" as const,
    reason: "This field is absent from the legacy Definition.",
    evidence: [],
  });
  const enabled = (field: string, declaration: unknown): BooleanClaim => {
    const value = mapping(declaration);
    cite(field, value);
    if (typeof value.enabled === "boolean") return known(value.enabled);
    return {
      kind: "unknown",
      reason: "The legacy Definition declares this field unknown.",
      evidence,
    };
  };
  try {
    cite("structure.tutorials", tutorial);
    const groups = strings(tutorial.groups) ? tutorial.groups : [];
    const [firstGroup, ...otherGroups] = groups;
    const tutorials: DefinitionControl["structure"]["tutorials"] | undefined =
      tutorial.layout === "flat"
        ? { kind: "flat", evidence }
        : tutorial.layout === "grouped" && firstGroup !== undefined
          ? { kind: "grouped", groups: [firstGroup, ...otherGroups], evidence }
          : undefined;
    if (tutorials === undefined) return undefined;
    const definition: Pick<
      DefinitionControl,
      "offering" | "structure" | "importers" | "exceptions"
    > = {
      offering: {
        academicYear: known(academicYear),
        semester: known(semester),
        status: known(status),
        timezone: missing(),
        academicUnits: missing(),
        prerequisites: missing(),
        mutualExclusion: missing(),
        courseType: missing(),
      },
      structure: {
        tutorials,
        quizzes: enabled("structure.assessments.quizzes", assessments.quizzes),
        tests: enabled("structure.assessments.tests", assessments.tests),
        assignments: enabled(
          "structure.assessments.assignments",
          assessments.assignments,
        ),
        projects: enabled("structure.projects", structure.projects),
        labs: enabled("structure.labs", structure.labs),
        resourceCategories: categories.map((entry, index) => {
          cite(`structure.resource_categories[${index}]`, entry);
          return { name: string(entry.name), evidence };
        }),
      },
      importers: importers.map((entry, index) => {
        cite(`sources.ntulearn[${index}]`, entry);
        return {
          integration: "ntulearn",
          role: string(entry.role),
          root: string(entry.destination),
          evidence,
        };
      }),
      exceptions: exceptions.map((entry, index) => {
        cite(`exceptions[${index}]`, entry);
        return {
          id: `exception:legacy-definition-${index + 1}`,
          rule: string(entry.rule),
          reason: string(entry.reason),
          evidence,
        };
      }),
    };
    const citations = Object.entries(mapping(record.evidence)).map(
      ([id, value]) => {
        const citation = mapping(value);
        return {
          id,
          source: string(citation.source),
          checkedAt: string(citation.checked_at),
        };
      },
    );
    return { definition, citations, citationLinks };
  } catch {
    return undefined;
  }
}

function mapping(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error("Invalid legacy Definition mapping.");
  return value;
}

function entries(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord))
    throw new Error("Invalid legacy Definition list.");
  return value;
}

function string(value: unknown): string {
  if (typeof value !== "string")
    throw new Error("Invalid legacy Definition scalar.");
  return value;
}

function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}
