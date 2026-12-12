import { outcomeFor } from "./audit-universal-structure.js";
import type { ModuleContract } from "./module-contract.js";
import { selectedAuthorityFindings } from "./selected-control-authority.js";
import type { AuditResult, ModuleControlAuditInput } from "./types.js";
import { validateAgents } from "./validate-agents.js";
import { validateCurationRegister } from "./validate-curation-register.js";
import { validateDefinition } from "./validate-definition.js";
import { validatePinnedDocuments } from "./validate-pinned-documents.js";
import { validateProfile } from "./validate-profile.js";
import { validateSourceMap } from "./validate-source-map.js";
import { validateTaskRegister } from "./validate-task-register.js";
import { validateTextbookRegister } from "./validate-textbook-register.js";

export function auditModuleControls(
  { moduleCode, semester, controls, selectedControls }: ModuleControlAuditInput,
  contract: ModuleContract,
): AuditResult {
  const definition = validateDefinition(
    controls.definition,
    moduleCode,
    semester,
    contract.version,
  );
  const findings = selectedAuthorityFindings(
    [
      ...definition.findings,
      ...validateProfile(
        controls.profile,
        definition.definition,
        definition.importerRoots,
      ),
      validateCurationRegister(controls.curationRegister),
      validateTaskRegister(controls.taskRegister, definition.importerRoots),
      validateSourceMap(controls.sourceMap),
      validateTextbookRegister(controls.textbookRegister, moduleCode),
      validateAgents(controls.agents, moduleCode),
      ...validatePinnedDocuments(
        controls,
        moduleCode,
        contract.pinnedDocuments,
      ),
    ],
    selectedControls,
  );
  return { outcome: outcomeFor(findings), findings };
}
