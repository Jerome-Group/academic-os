import { pinnedDocumentNames } from "../contract/pinned-documents.js";
import {
  type AuditObservation,
  compareAuditObservations,
  createAuditObservation,
  type ObservationComparison,
  type ObservationTarget,
} from "../observation/index.js";
import { auditModule } from "./audit-module.js";
import {
  contextualRule,
  deriveContextualStructure,
} from "./contextual-structure.js";
import type { ModuleContract } from "./module-contract.js";
import { applicableRuleIds } from "./module-contract.js";
import type {
  AuditResult,
  ContractRuleId,
  Inventory,
  ModuleControls,
} from "./types.js";
import { readDefinitionContractVersion } from "./validate-definition.js";

export interface ProposedConformanceOperation {
  kind: "create-directory" | "create-file";
  path: string;
  ruleId: ContractRuleId;
}

export interface ModuleConformancePlan extends AuditResult {
  proposedOperations: ProposedConformanceOperation[];
  observation: AuditObservation;
  comparison: ObservationComparison;
}

export function planModuleConformance(input: {
  contract: ModuleContract;
  target: ObservationTarget;
  controls: ModuleControls;
  inventory: Inventory;
  priorObservation?: AuditObservation;
  observedAt: string;
}): ModuleConformancePlan {
  assertUsableContract(input.contract);
  const context = deriveContextualStructure(input.controls.definition);
  const audit = auditModule(
    {
      moduleCode: input.target.moduleCode,
      semester: input.target.semester,
      controls: input.controls,
      inventory: input.inventory,
    },
    input.contract,
    context,
  );
  const observation = createAuditObservation({
    target: input.target,
    inventory: input.inventory,
    findings: audit.findings,
    observedAt: input.observedAt,
    contractVersion: readDefinitionContractVersion(input.controls.definition),
  });
  return {
    ...audit,
    proposedOperations: proposedOperations(input, context.paths),
    observation,
    comparison: compareAuditObservations(observation, input.priorObservation),
  };
}

function assertUsableContract(contract: ModuleContract): void {
  const rules = applicableRuleIds(contract);
  if (
    !Number.isInteger(contract.version) ||
    contract.version <= 0 ||
    contract.ruleIds.length === 0 ||
    rules.size !== contract.ruleIds.length ||
    contract.universalStructure.length === 0 ||
    contract.learningWorkspace.length === 0 ||
    pinnedDocumentNames.some(
      (name) => contract.pinnedDocuments[name] === undefined,
    )
  ) {
    throw new TypeError("Conformance planning requires a complete contract.");
  }
}

function proposedOperations(
  input: { contract: ModuleContract; inventory: Inventory },
  contextualPaths: readonly string[],
): ProposedConformanceOperation[] {
  const applicable = applicableRuleIds(input.contract);
  const present = new Set(input.inventory.entries.map(({ path }) => path));
  const universal = input.contract.universalStructure.flatMap(
    ([path, kind]): ProposedConformanceOperation[] =>
      present.has(path) || !applicable.has("MF-UNIVERSAL-001")
        ? []
        : [
            {
              kind: kind === "directory" ? "create-directory" : "create-file",
              path,
              ruleId: "MF-UNIVERSAL-001",
            },
          ],
  );
  const workspace = input.contract.learningWorkspace.flatMap(
    ([path, kind]): ProposedConformanceOperation[] =>
      present.has(path) || !applicable.has("MF-LEARNING-001")
        ? []
        : [
            {
              kind: kind === "directory" ? "create-directory" : "create-file",
              path,
              ruleId: "MF-LEARNING-001",
            },
          ],
  );
  const contextual = contextualPaths.flatMap(
    (path): ProposedConformanceOperation[] => {
      const ruleId = contextualRule(path);
      return present.has(path) || !applicable.has(ruleId)
        ? []
        : [{ kind: "create-directory", path, ruleId }];
    },
  );
  return [...universal, ...workspace, ...contextual].sort((left, right) =>
    left.path.localeCompare(right.path),
  );
}
