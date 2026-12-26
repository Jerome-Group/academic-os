import { auditContextualStructure } from "./audit-contextual-structure.js";
import { auditGovernedContent } from "./audit-governed-content.js";
import { auditLearningWorkspace } from "./audit-learning-workspace.js";
import { auditModuleControls } from "./audit-module-controls.js";
import {
  auditUniversalStructure,
  outcomeFor,
} from "./audit-universal-structure.js";
import { deriveContextualStructure } from "./contextual-structure.js";
import { applicableRuleIds, type ModuleContract } from "./module-contract.js";
import type { AuditResult, ModuleAuditInput } from "./types.js";

export function auditModule(
  input: ModuleAuditInput,
  contract: ModuleContract,
  context = deriveContextualStructure(input.controls.definition),
): AuditResult {
  const structure = auditUniversalStructure(
    input.inventory,
    contract.universalStructure,
  );
  const workspace = auditLearningWorkspace(
    input.inventory,
    contract.learningWorkspace,
  );
  const contextual = auditContextualStructure(input.inventory, context);
  const controls = auditModuleControls(input, contract);
  const governed = auditGovernedContent(input.inventory, context);
  const applicable = applicableRuleIds(contract);
  const findings = [
    ...structure.findings,
    ...workspace,
    ...contextual.findings,
    ...controls.findings,
    ...governed.findings,
  ].filter(({ ruleId }) => applicable.has(ruleId));
  return { outcome: outcomeFor(findings), findings };
}
