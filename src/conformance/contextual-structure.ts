import {
  artifactHomes,
  workspaceChildren,
} from "../contract/artifact-homes.js";
import { readModuleRecord } from "../controls/strict-json.js";

import type { ContractRuleId } from "./types.js";
import { isDirectoryName, isRecord, nonEmptyString } from "./value-shape.js";

export interface ContextualStructure {
  paths: string[];
  tutorialLayout?: "flat" | "grouped";
}

const assessmentPaths = {
  quizzes: artifactHomes.quiz,
  tests: artifactHomes.test,
  assignments: artifactHomes.assignment,
} as const;
const workspacePaths = {
  projects: artifactHomes.project,
  labs: artifactHomes.lab,
} as const;

export const contextualWorkspaceHomes = Object.values(workspacePaths);
export const contextualOptionalHomes = [
  ...Object.values(assessmentPaths),
  ...contextualWorkspaceHomes,
];

export function contextualRule(path: string): ContractRuleId {
  if (path.startsWith("20 Tutorials/")) return "MF-TUTORIALS-001";
  if (path.startsWith("30 Assessments/")) return "MF-ASSESSMENTS-001";
  if (path.startsWith("40 Projects and Labs/")) return "MF-WORKSPACES-001";
  return "MF-OPEN-001";
}

export function deriveContextualStructure(
  definitionSource: string | undefined,
): ContextualStructure {
  if (definitionSource === undefined)
    return {
      paths: [],
    };
  const parsed = readModuleRecord(definitionSource);
  const value = "problems" in parsed ? undefined : parsed.value;
  if (!isRecord(value)) {
    return {
      paths: [],
    };
  }
  const structure = isRecord(value.structure) ? value.structure : {};
  const evidence = isRecord(value.evidence) ? value.evidence : {};
  const paths: string[] = [];
  const tutorials = isRecord(structure.tutorials) ? structure.tutorials : {};
  if (
    tutorials.layout === "grouped" &&
    hasApprovedEvidence(tutorials, evidence) &&
    Array.isArray(tutorials.groups)
  ) {
    for (const group of tutorials.groups) {
      if (isDirectoryName(group)) paths.push(`20 Tutorials/${group}`);
    }
  }
  const assessments = isRecord(structure.assessments)
    ? structure.assessments
    : {};
  for (const [name, path] of Object.entries(assessmentPaths)) {
    if (
      isRecord(assessments[name]) &&
      assessments[name].enabled === true &&
      hasApprovedEvidence(assessments[name], evidence)
    ) {
      paths.push(path);
    }
  }
  for (const [name, path] of Object.entries(workspacePaths)) {
    if (
      isRecord(structure[name]) &&
      structure[name].enabled === true &&
      hasApprovedEvidence(structure[name], evidence)
    ) {
      paths.push(path, ...workspaceChildren.map((child) => `${path}/${child}`));
    }
  }
  if (Array.isArray(structure.resource_categories)) {
    for (const category of structure.resource_categories) {
      if (
        isRecord(category) &&
        isDirectoryName(category.name) &&
        hasApprovedEvidence(category, evidence)
      ) {
        paths.push(`90 Resources/${category.name}`);
      }
    }
  }
  const orderedPaths = [...new Set(paths)];
  return {
    paths: orderedPaths,
    ...(tutorials.layout === "flat" || tutorials.layout === "grouped"
      ? { tutorialLayout: tutorials.layout }
      : {}),
  };
}

function hasApprovedEvidence(
  declaration: Record<string, unknown>,
  evidence: Record<string, unknown>,
): boolean {
  return (
    Array.isArray(declaration.evidence) &&
    declaration.evidence.length > 0 &&
    declaration.evidence.every(
      (reference) =>
        nonEmptyString(reference) &&
        Object.hasOwn(evidence, reference) &&
        isRecord(evidence[reference]),
    )
  );
}
