import { isAbsolute, win32 } from "node:path";

import { isAcademicYear } from "../contract/academic-name.js";
import { isDoDate } from "../tasks/do-date.js";
import { contractRuleEnforcement } from "./rule-enforcement.js";
import { isDirectoryName, isRecord, nonEmptyString } from "./value-shape.js";

export const contextualAssessments = [
  "quizzes",
  "tests",
  "assignments",
] as const;
export const contextualWorkspaces = ["projects", "labs"] as const;
interface DefinitionIdentity<Semester> {
  code: string;
  title: string;
  academicYear: string;
  semester: Semester;
}

export type ValidatedDefinition = DefinitionIdentity<number>;
export type PersonalDefinition =
  ValidatedDefinition | DefinitionIdentity<"unknown">;

export function readDefinitionIdentity(
  value: Record<string, unknown>,
): ValidatedDefinition | undefined {
  return readIdentity(value, (term) => typeof term === "number");
}

export function readPersonalIdentity(
  value: Record<string, unknown>,
): PersonalDefinition | undefined {
  return readIdentity(
    value,
    (term) => typeof term === "number" || term === "unknown",
  );
}

function readIdentity<Semester>(
  value: Record<string, unknown>,
  isSemester: (term: unknown) => term is Semester,
): DefinitionIdentity<Semester> | undefined {
  const module = value.module;
  const offering = value.offering;
  if (
    !isRecord(module) ||
    !isRecord(offering) ||
    !nonEmptyString(module.code) ||
    !nonEmptyString(module.title) ||
    !nonEmptyString(offering.academic_year) ||
    !isSemester(offering.semester)
  ) {
    return undefined;
  }
  return {
    code: module.code,
    title: module.title,
    academicYear: offering.academic_year,
    semester: offering.semester,
  };
}

export function validateDefinitionShape(
  value: Record<string, unknown>,
  identity: PersonalDefinition | undefined,
): string[] {
  return [
    ...validateDeclaredFields(value),
    ...validatePortableValues(value),
    ...validateIdentityAndOffering(value, identity),
    ...validateStructure(value.structure),
    ...validateEvidence(value.evidence),
    ...validateExceptions(value.exceptions),
  ];
}

function validateDeclaredFields(value: Record<string, unknown>): string[] {
  const problems = undeclaredFields(value, "Definition", [
    "schema_version",
    "contract_version",
    "module",
    "offering",
    "structure",
    "evidence",
    "exceptions",
  ]);
  if (isRecord(value.module)) {
    problems.push(
      ...undeclaredFields(value.module, "module", ["code", "title"]),
    );
  }
  if (isRecord(value.offering)) {
    problems.push(
      ...undeclaredFields(value.offering, "offering", [
        "academic_year",
        "semester",
        "status",
      ]),
    );
  }
  if (isRecord(value.structure)) {
    problems.push(
      ...undeclaredFields(value.structure, "structure", [
        "tutorials",
        "assessments",
        "projects",
        "labs",
        "resource_categories",
      ]),
    );
    if (isRecord(value.structure.tutorials)) {
      problems.push(
        ...undeclaredFields(value.structure.tutorials, "structure.tutorials", [
          "layout",
          "groups",
          "evidence",
        ]),
      );
    }
    if (isRecord(value.structure.assessments)) {
      problems.push(
        ...undeclaredFields(
          value.structure.assessments,
          "structure.assessments",
          [...contextualAssessments],
        ),
      );
      for (const category of contextualAssessments) {
        const declaration = value.structure.assessments[category];
        if (isRecord(declaration)) {
          problems.push(
            ...undeclaredFields(
              declaration,
              `structure.assessments.${category}`,
              ["enabled", "evidence"],
            ),
          );
        }
      }
    }
    for (const workspace of contextualWorkspaces) {
      const declaration = value.structure[workspace];
      if (isRecord(declaration)) {
        problems.push(
          ...undeclaredFields(declaration, `structure.${workspace}`, [
            "enabled",
            "evidence",
          ]),
        );
      }
    }
    if (Array.isArray(value.structure.resource_categories)) {
      for (const [
        index,
        category,
      ] of value.structure.resource_categories.entries()) {
        if (isRecord(category)) {
          problems.push(
            ...undeclaredFields(
              category,
              `structure.resource_categories[${index}]`,
              ["name", "evidence"],
            ),
          );
        }
      }
    }
  }
  if (isRecord(value.evidence)) {
    for (const [name, item] of Object.entries(value.evidence)) {
      if (isRecord(item)) {
        problems.push(
          ...undeclaredFields(item, `evidence.${name}`, [
            "source",
            "checked_at",
          ]),
        );
      }
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      if (isRecord(exception)) {
        problems.push(
          ...undeclaredFields(exception, `exceptions[${index}]`, [
            "rule",
            "reason",
            "evidence",
          ]),
        );
      }
    }
  }
  return problems;
}

function undeclaredFields(
  value: Record<string, unknown>,
  location: string,
  allowed: readonly string[],
): string[] {
  const allowedFields = new Set(allowed);
  return Object.keys(value)
    .filter((field) => !allowedFields.has(field))
    .sort()
    .map((field) => `${location} has undeclared field ${field}.`);
}

function validatePortableValues(
  value: unknown,
  location = "Definition",
): string[] {
  if (typeof value === "string") {
    return isAbsolute(value) ||
      win32.isAbsolute(value) ||
      value.startsWith("~/")
      ? [
          `${location} contains absolute personal path ${JSON.stringify(value)}.`,
        ]
      : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      validatePortableValues(item, `${location}[${index}]`),
    );
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([field, item]) =>
    validatePortableValues(item, `${location}.${field}`),
  );
}

function validateIdentityAndOffering(
  value: Record<string, unknown>,
  identity: PersonalDefinition | undefined,
): string[] {
  if (identity === undefined) {
    return [
      "module.code, module.title, offering.academic_year, and numeric offering.semester are required.",
    ];
  }
  const problems =
    identity.semester === "unknown"
      ? validateNonSemesterIdentity(identity, value.exceptions)
      : validateCourseIdentity(identity);
  const offering = value.offering;
  if (
    !isRecord(offering) ||
    typeof offering.status !== "string" ||
    !["active", "past", "future"].includes(offering.status)
  ) {
    problems.push("offering.status must be active, past, or future.");
  }
  return problems;
}

function validateCourseIdentity(identity: ValidatedDefinition): string[] {
  const problems: string[] = [];
  if (!/^[A-Z]{2,4}\d{4}[A-Z]?$/.test(identity.code)) {
    problems.push(
      `module.code ${identity.code} is not an uppercase module code.`,
    );
  }
  if (!isAcademicYear(identity.academicYear)) {
    problems.push(
      `offering.academic_year ${identity.academicYear} is not consecutive YYYY-YYYY.`,
    );
  }
  if (identity.semester !== 1 && identity.semester !== 2) {
    problems.push(`offering.semester ${identity.semester} is not 1 or 2.`);
  }
  return problems;
}

function validateNonSemesterIdentity(
  identity: DefinitionIdentity<"unknown">,
  exceptions: unknown,
): string[] {
  const problems: string[] = [];
  if (!/^[A-Z]+$/u.test(identity.code)) {
    problems.push(
      "A non-semester module.code must contain uppercase letters only.",
    );
  }
  if (identity.academicYear !== "unknown") {
    problems.push('A non-semester offering.academic_year must be "unknown".');
  }
  const rules = new Set<string>();
  if (Array.isArray(exceptions)) {
    for (const exception of exceptions) {
      if (!isRecord(exception) || !nonEmptyString(exception.rule)) continue;
      if (Object.hasOwn(contractRuleEnforcement, exception.rule)) {
        rules.add(exception.rule);
      } else {
        problems.push(
          `Exception cites unknown Module rule ${JSON.stringify(exception.rule)}.`,
        );
      }
    }
  }
  for (const rule of ["MF-ROOT-001", "MF-DEFINITION-001"]) {
    if (!rules.has(rule)) {
      problems.push(
        `A non-semester workspace requires an evidenced ${rule} exception.`,
      );
    }
  }
  return problems;
}

function validateStructure(value: unknown): string[] {
  if (!isRecord(value)) return ["structure must be a mapping."];
  const problems: string[] = [];
  const tutorials = value.tutorials;
  if (
    !isRecord(tutorials) ||
    typeof tutorials.layout !== "string" ||
    !["flat", "grouped"].includes(tutorials.layout)
  ) {
    problems.push("structure.tutorials.layout must be flat or grouped.");
  } else if (tutorials.layout === "grouped") {
    if (
      !Array.isArray(tutorials.groups) ||
      tutorials.groups.length === 0 ||
      !tutorials.groups.every(isDirectoryName) ||
      new Set(tutorials.groups).size !== tutorials.groups.length
    ) {
      problems.push(
        "grouped structure.tutorials requires a non-empty list of unique directory names in groups.",
      );
    }
    validateEvidenceList(tutorials, "structure.tutorials", problems);
  } else if ("groups" in tutorials) {
    problems.push("flat structure.tutorials must not declare groups.");
  }
  const assessments = value.assessments;
  if (!isRecord(assessments)) {
    problems.push("structure.assessments must be a mapping.");
  } else {
    for (const category of contextualAssessments) {
      validateEnabledDeclaration(
        assessments[category],
        `structure.assessments.${category}`,
        problems,
      );
    }
  }
  for (const workspace of contextualWorkspaces) {
    validateEnabledDeclaration(
      value[workspace],
      `structure.${workspace}`,
      problems,
    );
  }
  if (!Array.isArray(value.resource_categories)) {
    problems.push("structure.resource_categories must be a list.");
  } else {
    const names: string[] = [];
    for (const [index, category] of value.resource_categories.entries()) {
      if (!isRecord(category) || !isDirectoryName(category.name)) {
        problems.push(
          `structure.resource_categories[${index}] requires one directory name.`,
        );
        continue;
      }
      if (category.name === "00 Unclassified") {
        problems.push(
          "structure.resource_categories must not redeclare 00 Unclassified.",
        );
      }
      names.push(category.name);
      validateEvidenceList(
        category,
        `structure.resource_categories[${index}]`,
        problems,
      );
    }
    if (new Set(names).size !== names.length) {
      problems.push("structure.resource_categories contains duplicate names.");
    }
  }
  return problems;
}

function validateEvidenceList(
  value: Record<string, unknown>,
  field: string,
  problems: string[],
): void {
  if (
    !Array.isArray(value.evidence) ||
    value.evidence.length === 0 ||
    !value.evidence.every(nonEmptyString)
  ) {
    problems.push(`${field} requires a non-empty evidence reference list.`);
  }
}

function validateEvidence(value: unknown): string[] {
  if (!isRecord(value)) return ["evidence must be a mapping."];
  const problems: string[] = [];
  for (const [name, item] of Object.entries(value)) {
    if (
      !isRecord(item) ||
      !nonEmptyString(item.source) ||
      !isDoDate(item.checked_at)
    ) {
      problems.push(
        `evidence.${name} requires source and checked_at in YYYY-MM-DD form.`,
      );
    }
  }
  return problems;
}

function validateExceptions(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return ["exceptions must be a list, including when empty."];
  }
  const problems: string[] = [];
  for (const [index, exception] of value.entries()) {
    if (
      !isRecord(exception) ||
      !nonEmptyString(exception.rule) ||
      !nonEmptyString(exception.reason) ||
      !Array.isArray(exception.evidence) ||
      exception.evidence.length === 0 ||
      !exception.evidence.every(nonEmptyString)
    ) {
      problems.push(
        `exceptions[${index}] requires rule, reason, and a non-empty evidence reference list.`,
      );
    }
  }
  return problems;
}

function validateEnabledDeclaration(
  value: unknown,
  field: string,
  problems: string[],
): void {
  if (
    !isRecord(value) ||
    ![true, false, "unknown"].includes(value.enabled as never)
  ) {
    problems.push(`${field}.enabled must be true, false, or unknown.`);
  }
}
