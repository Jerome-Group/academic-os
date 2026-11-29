import {
  selectedAuthorityFindings,
  selectedAuthorityStructure,
} from "./selected-control-authority.js";
import { auditLearningWorkspace } from "./audit-learning-workspace.js";
import { auditModuleControls } from "./audit-module-controls.js";
import { auditContextualStructure } from "./audit-contextual-structure.js";
import { auditGovernedContent } from "./audit-governed-content.js";
import {
  auditUniversalStructure,
  outcomeFor,
} from "./audit-universal-structure.js";
import { deriveContextualStructure } from "./contextual-structure.js";
import type { AuditResult, ModuleAuditInput } from "./types.js";
import { applicableRuleIds, type ModuleContract } from "./module-contract.js";

export function auditModule(
  input: ModuleAuditInput,
  contract: ModuleContract,
): AuditResult {
  const contextualExpectation = deriveContextualStructure(
    input.controls.definition,
  );
  const structure = auditUniversalStructure(
    input.inventory,
    contextualExpectation.rootPaths,
    selectedAuthorityStructure(
      contract.universalStructure,
      input.selectedControls,
    ),
  );
  const workspace = auditLearningWorkspace(
    input.inventory,
    contract.learningWorkspace,
  );
  const contextual = auditContextualStructure(
    input.inventory,
    input.controls.definition,
  );
  const controls = auditModuleControls(input, contract);
  const governed = auditGovernedContent(
    input.selectedControls === undefined
      ? input.inventory
      : {
          ...input.inventory,
          entries: input.inventory.entries.filter(
            ({ path }) => path !== "00 Module Admin/01 Module Records.json",
          ),
        },
    input.controls.definition,
  );
  const applicable = applicableRuleIds(contract);
  const findings = selectedAuthorityFindings(
    [
      ...structure.findings,
      ...workspace,
      ...contextual.findings,
      ...controls.findings,
      ...governed.findings,
    ].filter(({ ruleId }) => applicable.has(ruleId)),
    input.selectedControls,
  );
  return {
    outcome: outcomeFor(findings),
    findings,
    ...(input.selectedControls === undefined
      ? {}
      : { selectedControls: input.selectedControls }),
  };
}
