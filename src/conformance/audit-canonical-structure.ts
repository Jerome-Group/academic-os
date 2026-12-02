import { moduleHeadPath } from "../controls/authority-paths.js";
import type { ControlRead } from "../controls/types.js";
import { auditLearningWorkspace } from "./audit-learning-workspace.js";
import {
  auditUniversalStructure,
  outcomeFor,
} from "./audit-universal-structure.js";
import { canonicalContextConformance } from "./canonical-context-conformance.js";
import { moduleControlPaths } from "./control-paths.js";
import { applicableRuleIds, type ModuleContract } from "./module-contract.js";
import type { ContractRuleId, Inventory, InventoryEntryKind } from "./types.js";

const displacedPaths = new Set<string>([
  moduleControlPaths.definition,
  moduleControlPaths.sourceMap,
  moduleControlPaths.taskRegister,
  moduleControlPaths.textbookRegister,
  moduleControlPaths.context,
]);
const structuralRules: readonly ContractRuleId[] = [
  "MF-UNIVERSAL-001",
  "MF-ROOT-002",
  "MF-LEARNING-001",
  "MF-CONTEXT-001",
];

export function auditCanonicalStructure(
  read: ControlRead,
  inventory: Inventory,
  contract: ModuleContract,
) {
  if (
    read.kind !== "canonical" ||
    read.coverage !== "validated-module-data" ||
    inventory.provenance?.source !== "mounted" ||
    inventory.provenance.completeness !== "complete"
  )
    return undefined;
  const contextConformance = canonicalContextConformance(read);
  if (!contextConformance) return undefined;

  const selectedPaths = [
    moduleHeadPath,
    read.shape.head.generation.file,
    ...read.controls.map(({ path }) => path),
  ];
  const required = new Map<string, InventoryEntryKind>(
    contract.universalStructure.filter(([path]) => !displacedPaths.has(path)),
  );
  for (const path of selectedPaths) {
    required.set(path, "file");
    if (path.startsWith(".academic-os/"))
      required.set(".academic-os", "directory");
  }
  const importerRoots = new Set(
    read.controls
      .flatMap(({ value }) =>
        "role" in value && value.role === "definition"
          ? value.importers.map(({ root }) => root)
          : [],
      )
      .filter((path) => !path.includes("/")),
  );
  const applicable = applicableRuleIds(contract);
  const findings = [
    ...auditUniversalStructure(inventory, importerRoots, [...required])
      .findings,
    ...auditLearningWorkspace(inventory, contract.learningWorkspace),
    ...contextConformance.findings,
  ].filter(({ ruleId }) => applicable.has(ruleId));
  return {
    outcome: "partial" as const,
    coverage: "canonical-structure" as const,
    controlShape: read.shape,
    controlReadCoverage: read.coverage,
    inventoryProvenance: inventory.provenance,
    contextConformance,
    structuralOutcome: outcomeFor(findings),
    evaluatedRules: structuralRules.filter((rule) => applicable.has(rule)),
    unavailable: [
      "domain-conformance",
      "history-comparison",
      "repair-planning",
    ] as const,
    findings,
  };
}
