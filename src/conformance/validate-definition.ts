import { readModuleRecord } from "../controls/strict-json.js";

import { controlFinding, failedControl } from "./control-finding.js";
import { writtenControlPaths } from "./control-paths.js";
import {
  contextualAssessments,
  contextualWorkspaces,
  type PersonalDefinition,
  readDefinitionIdentity,
  readPersonalIdentity,
  type ValidatedDefinition,
  validateDefinitionShape,
} from "./definition-shape.js";
import type { Finding } from "./types.js";
import { isRecord, nonEmptyString } from "./value-shape.js";

const definitionPath = writtenControlPaths.definition;
export const supportedContractVersion = 10 as const;
export function isCompatibleContractVersion(
  version: unknown,
  requestedVersion: number = supportedContractVersion,
): boolean {
  return version === requestedVersion;
}

export type { ValidatedDefinition } from "./definition-shape.js";

export interface DefinitionValidation<Identity = ValidatedDefinition> {
  findings: Finding[];
  definition?: Identity;
}

export function readDefinitionContractVersion(
  source: string | undefined,
): number | "unavailable" {
  if (source === undefined) return "unavailable";
  const parsed = parseDefinitionSource(source);
  if (parsed.errors.length > 0) return "unavailable";
  const value = parsed.value;
  if (!isRecord(value) || typeof value.contract_version !== "number") {
    return "unavailable";
  }
  return Number.isInteger(value.contract_version) && value.contract_version > 0
    ? value.contract_version
    : "unavailable";
}

export function validateDefinition(
  source: string | undefined,
  expectedCode: string,
  expectedSemester: string,
  expectedContractVersion: number = supportedContractVersion,
): DefinitionValidation {
  return validateDefinitionRecord(
    source,
    expectedContractVersion,
    readDefinitionIdentity,
    (identity) =>
      validateSelectedIdentity(identity, expectedCode, expectedSemester),
  );
}

export function validatePersonalDefinition(
  source: string | undefined,
): DefinitionValidation<PersonalDefinition> {
  return validateDefinitionRecord(
    source,
    supportedContractVersion,
    readPersonalIdentity,
  );
}

function validateDefinitionRecord<Identity extends PersonalDefinition>(
  source: string | undefined,
  expectedContractVersion: number,
  readIdentity: (value: Record<string, unknown>) => Identity | undefined,
  validateSelection?: (identity: Identity) => Finding,
): DefinitionValidation<Identity> {
  if (source === undefined) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          `No readable control exists at ${definitionPath}.`,
        ]),
      ],
    };
  }

  const parsed = parseDefinitionSource(source);
  if (parsed.errors.length > 0) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, parsed.errors),
      ],
    };
  }

  const value = parsed.value;
  if (!isRecord(value)) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          "The JSON root is not an object.",
        ]),
      ],
    };
  }

  const findings: Finding[] = [];
  const versionProblems = validateVersions(value, expectedContractVersion);
  findings.push(
    versionProblems.length === 0
      ? controlFinding(
          "MF-DEFINITION-001",
          definitionPath,
          "pass",
          `schema_version is 3 and contract_version is the requested version ${expectedContractVersion}.`,
          "The Definition uses supported schema and contract versions.",
        )
      : failedControl("MF-DEFINITION-001", definitionPath, versionProblems),
  );
  if (versionProblems.length > 0) {
    return { findings };
  }

  const identity = readIdentity(value);
  const shapeProblems = validateDefinitionShape(value, identity);
  findings.push(
    shapeProblems.length === 0
      ? controlFinding(
          "MF-DEFINITION-001",
          definitionPath,
          "pass",
          "Identity, offering, structure, evidence, and exceptions match schema version 3.",
          "The Definition contains the required machine-readable fields.",
        )
      : failedControl("MF-DEFINITION-001", definitionPath, shapeProblems),
  );

  if (identity !== undefined && validateSelection !== undefined) {
    findings.push(validateSelection(identity));
  }

  const evidenceProblems = validateContextEvidence(value);
  findings.push(
    evidenceProblems.length === 0
      ? controlFinding(
          "MF-DEFINITION-002",
          definitionPath,
          "pass",
          "Every enabled contextual category cites declared evidence; no structure is ambiguous.",
          "Context-derived structure has sufficient evidence.",
        )
      : controlFinding(
          "MF-DEFINITION-002",
          definitionPath,
          "requires-decision",
          evidenceProblems.join(" "),
          "Context-derived structure cannot be selected from this evidence.",
        ),
  );

  return {
    findings,
    ...(identity === undefined ? {} : { definition: identity }),
  };
}

function validateSelectedIdentity(
  identity: ValidatedDefinition,
  expectedCode: string,
  expectedSemester: string,
): Finding {
  const expectedTerm = semesterNumber(expectedSemester);
  const contradictions = [
    ...(identity.code === expectedCode
      ? []
      : [
          `module.code is ${identity.code}; selected module is ${expectedCode}.`,
        ]),
    ...(expectedTerm === undefined || identity.semester === expectedTerm
      ? []
      : [
          `offering.semester is ${identity.semester}; selected semester ${expectedSemester} denotes semester ${expectedTerm}.`,
        ]),
  ];
  return contradictions.length === 0
    ? controlFinding(
        "MF-DEFINITION-001",
        definitionPath,
        "pass",
        `Definition identifies ${identity.code}, ${identity.academicYear} semester ${identity.semester}.`,
        "Definition identity and offering agree with the selected module.",
      )
    : controlFinding(
        "MF-DEFINITION-001",
        definitionPath,
        "requires-decision",
        contradictions.join(" "),
        "Selected-folder and Definition evidence contradict each other.",
      );
}

function validateVersions(
  value: Record<string, unknown>,
  expectedContractVersion: number,
): string[] {
  const problems: string[] = [];
  if (value.schema_version !== 3) {
    problems.push(
      `Unsupported schema_version ${renderValue(value.schema_version)}; supported version is 3.`,
    );
  }
  if (
    !isCompatibleContractVersion(
      value.contract_version,
      expectedContractVersion,
    )
  ) {
    problems.push(
      typeof value.contract_version === "number" &&
        value.contract_version < expectedContractVersion
        ? `contract_version ${value.contract_version} requires upgrade to requested version ${expectedContractVersion}.`
        : `Unsupported contract_version ${renderValue(value.contract_version)}; requested version is ${expectedContractVersion}.`,
    );
  }
  return problems;
}

function parseDefinitionSource(source: string): {
  value: unknown;
  errors: string[];
} {
  const parsed = readModuleRecord(source);
  return "problems" in parsed
    ? { value: undefined, errors: parsed.problems }
    : { value: parsed.value, errors: [] };
}

function validateContextEvidence(value: Record<string, unknown>): string[] {
  const evidence = isRecord(value.evidence) ? value.evidence : {};
  const problems: string[] = [];
  const structure = isRecord(value.structure) ? value.structure : {};
  const tutorials = isRecord(structure.tutorials)
    ? structure.tutorials
    : undefined;
  if (tutorials?.layout === "grouped") {
    validateReferenceList(tutorials, "structure.tutorials", evidence, problems);
  }
  const assessments = isRecord(structure.assessments)
    ? structure.assessments
    : {};
  for (const category of contextualAssessments) {
    validateEvidenceReferences(
      assessments[category],
      `structure.assessments.${category}`,
      evidence,
      problems,
    );
  }
  for (const workspace of contextualWorkspaces) {
    validateEvidenceReferences(
      structure[workspace],
      `structure.${workspace}`,
      evidence,
      problems,
    );
  }
  if (Array.isArray(structure.resource_categories)) {
    for (const [index, category] of structure.resource_categories.entries()) {
      validateReferenceList(
        category,
        `structure.resource_categories[${index}]`,
        evidence,
        problems,
      );
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      validateReferenceList(
        exception,
        `exceptions[${index}]`,
        evidence,
        problems,
      );
    }
  }
  return problems;
}

function validateEvidenceReferences(
  declaration: unknown,
  field: string,
  evidence: Record<string, unknown>,
  problems: string[],
): void {
  if (!isRecord(declaration)) return;
  if (declaration.enabled === "unknown") {
    problems.push(`${field}.enabled is unknown.`);
    return;
  }
  if (declaration.enabled === true) {
    validateReferenceList(declaration, field, evidence, problems);
  }
}

function validateReferenceList(
  declaration: unknown,
  field: string,
  evidence: Record<string, unknown>,
  problems: string[],
): void {
  if (
    !isRecord(declaration) ||
    !Array.isArray(declaration.evidence) ||
    declaration.evidence.length === 0
  ) {
    problems.push(`${field} has no evidence references.`);
    return;
  }
  for (const reference of declaration.evidence) {
    if (
      !nonEmptyString(reference) ||
      !Object.hasOwn(evidence, reference) ||
      !isRecord(evidence[reference])
    ) {
      problems.push(
        `${field} cites undeclared evidence ${renderValue(reference)}.`,
      );
    }
  }
}

export function semesterNumber(semester: string): number | undefined {
  const match = /S([12])$/.exec(semester);
  return match === null ? undefined : Number(match[1]);
}

function renderValue(value: unknown): string {
  return value === undefined ? "<missing>" : JSON.stringify(value);
}
