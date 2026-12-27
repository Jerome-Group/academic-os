import { createHash } from "node:crypto";
import { join } from "node:path";
import type {
  InventoryProvenance,
  ResearchAuditResult,
  ResearchProjectInventory,
} from "../conformance/index.js";
import { inventoriesCanBeCompared } from "../observation/compare-observation-findings.js";
import {
  compareResearchAuditObservations,
  createResearchAuditObservation,
  isResearchAuditObservation,
  type ResearchAuditObservation,
  type ResearchObservationComparison,
  readObservationEnvelope,
  readResearchObservationEnvelope,
  researchObservationSchemaVersion,
  researchRuleSetVersion,
} from "../observation/index.js";
import {
  appendObservationFile,
  readLatestObservation,
} from "./audit-observation-files.js";
import type { ResolvedConfiguredResearchProjectRoots } from "./resolve-configured-research-project-roots.js";
import type { HistoryDiagnostic, ObservationPublisher } from "./types.js";

export interface RecordResearchProjectAuditObservationInput {
  target: ResolvedConfiguredResearchProjectRoots;
  inventory: ResearchProjectInventory;
  result: ResearchAuditResult;
  observedAt: string;
  contractVersion: number | "unavailable";
}

export interface ResearchProjectAuditHistory {
  previous?: ResearchAuditObservation;
  diagnostics: HistoryDiagnostic[];
}

export interface RecordedResearchProjectAuditObservation {
  observation: ResearchAuditObservation;
  observationPath: string;
  comparison: ResearchObservationComparison;
  historyDiagnostics: HistoryDiagnostic[];
}

export async function recordResearchProjectAuditObservation(
  input: RecordResearchProjectAuditObservationInput,
  publisher?: ObservationPublisher,
): Promise<RecordedResearchProjectAuditObservation> {
  const history = await readResearchProjectAuditHistory(
    input.target,
    input.inventory.provenance,
  );
  const observation = createResearchAuditObservation({
    target: {
      kind: "research-project",
      projectKey: input.target.project.key,
      profile: input.target.project.profile ?? "generic",
      identity: input.target.projectRoot,
    },
    inventory: input.inventory,
    findings: input.result.findings,
    observedAt: input.observedAt,
    contractVersion: input.contractVersion,
  });
  const comparison = compareResearchAuditObservations(
    observation,
    history.previous,
  );
  const directory = researchObservationDirectory(input.target);
  const observationPath = await appendObservationFile(
    directory,
    observation,
    observationFiles,
    publisher,
  );
  return {
    observation,
    observationPath,
    comparison,
    historyDiagnostics: history.diagnostics,
  };
}

const observationFiles = {
  temporaryPrefix: ".research-observation-",
  missing: "No prior Research-project observation exists for this target.",
  interrupted:
    "An interrupted Research-project observation write was preserved for inspection.",
  unreadable: "Research-project observation history does not match its schema.",
  publicationFailed:
    "Research-project observation could not be appended atomically; any temporary write was preserved.",
};

export async function readResearchProjectAuditHistory(
  target: ResolvedConfiguredResearchProjectRoots,
  provenance: InventoryProvenance | undefined,
): Promise<ResearchProjectAuditHistory> {
  const corrupt = {
    kind: "corrupt-history" as const,
    message: observationFiles.unreadable,
  };
  const incompatible = {
    kind: "incompatible-history" as const,
    message:
      "Observation history uses a different target kind, schema, rule set, profile, or identity.",
  };
  return await readLatestObservation<ResearchAuditObservation>(
    researchObservationDirectory(target),
    observationFiles,
    (value) => {
      const envelope = readResearchObservationEnvelope(value);
      if (envelope === undefined) {
        return readObservationEnvelope(value) === undefined
          ? corrupt
          : incompatible;
      }
      if (
        envelope.schemaVersion !== researchObservationSchemaVersion ||
        envelope.ruleSetVersion !== researchRuleSetVersion ||
        envelope.target.identity !== target.projectRoot ||
        envelope.target.projectKey !== target.project.key ||
        envelope.target.profile !== (target.project.profile ?? "generic")
      )
        return incompatible;
      if (!isResearchAuditObservation(value)) return corrupt;
      if (!inventoriesCanBeCompared(provenance, value.inventory.provenance)) {
        return {
          kind: "incompatible-history",
          message:
            "Observation history lacks complete inventory for the selected source and target.",
        };
      }
      return { observation: value };
    },
  );
}

function researchObservationDirectory(
  target: ResolvedConfiguredResearchProjectRoots,
): string {
  const targetKey = createHash("sha256")
    .update(target.projectRoot)
    .digest("hex");
  return join(target.stateRoot, "observations", "research-projects", targetKey);
}
