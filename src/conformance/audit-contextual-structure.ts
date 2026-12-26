import { outcomeFor } from "./audit-universal-structure.js";
import {
  type ContextualStructure,
  contextualOptionalHomes,
  contextualRule,
  contextualWorkspaceHomes,
} from "./contextual-structure.js";
import { directChildDirectories, directChildren } from "./inventory-paths.js";
import { enforcementForRule } from "./rule-enforcement.js";
import type {
  AuditResult,
  Finding,
  Inventory,
  InventoryEntry,
} from "./types.js";

export function auditContextualStructure(
  inventory: Inventory,
  expected: ContextualStructure,
): AuditResult {
  const entriesByPath = new Map(
    inventory.entries.map((entry) => [entry.path, entry]),
  );
  const findings = expected.paths.map((path): Finding => {
    const entry = entriesByPath.get(path);
    const ruleId = contextualRule(path);
    if (entry?.kind === "directory") {
      return {
        ruleId,
        enforcement: enforcementForRule(ruleId),
        status: "pass",
        severity: "information",
        path,
        evidence: `Inventory contains a directory at ${path}.`,
        explanation: "The approved context-derived directory is present.",
        applicability: "The Module Definition declares this structure.",
      };
    }
    return {
      ruleId,
      enforcement: enforcementForRule(ruleId),
      status: "fail",
      severity: "error",
      path,
      evidence:
        entry === undefined
          ? `Inventory has no entry at ${path}.`
          : `Inventory identifies ${path} as a ${entry.kind}.`,
      explanation: "The approved context-derived directory is required.",
      applicability: "The Module Definition declares this structure.",
    };
  });
  findings.push(
    ...unexpectedControlledStructure(inventory, entriesByPath, expected),
  );
  return { outcome: outcomeFor(findings), findings };
}

function unexpectedControlledStructure(
  inventory: Inventory,
  entriesByPath: ReadonlyMap<string, InventoryEntry>,
  expected: ContextualStructure,
): Finding[] {
  const expectedPaths = new Set(expected.paths);
  const findings: Finding[] = [];
  for (const path of contextualOptionalHomes) {
    if (entriesByPath.has(path) && !expectedPaths.has(path)) {
      findings.push(unapprovedFinding(path));
    }
  }
  const tutorialDirectories = directChildDirectories(
    inventory,
    "20 Tutorials",
  ).filter((path) => !expectedPaths.has(path));
  if (expected.tutorialLayout !== undefined) {
    findings.push(...tutorialDirectories.map(unapprovedFinding));
  }
  findings.push(
    ...directChildDirectories(inventory, "90 Resources")
      .filter(
        (path) =>
          path !== "90 Resources/00 Unclassified" && !expectedPaths.has(path),
      )
      .map(unapprovedFinding),
  );
  for (const workspacePath of contextualWorkspaceHomes) {
    if (!expectedPaths.has(workspacePath)) continue;
    findings.push(
      ...directChildren(inventory, workspacePath)
        .filter((path) => !expectedPaths.has(path))
        .map(unapprovedFinding),
    );
  }
  return findings;
}

function unapprovedFinding(path: string): Finding {
  const ruleId = contextualRule(path);
  return {
    ruleId,
    enforcement: enforcementForRule(ruleId),
    status: "fail",
    severity: "error",
    path,
    evidence: `Inventory contains undeclared contextual entry ${path}.`,
    explanation: "The Module Definition excludes this controlled structure.",
    applicability:
      "Context-derived structure is controlled by the Module Definition.",
  };
}
