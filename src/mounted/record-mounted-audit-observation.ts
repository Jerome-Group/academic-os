import { createHash } from "node:crypto";
import { join } from "node:path";
import type { InventoryProvenance } from "../conformance/index.js";
import { inventoriesCanBeCompared } from "../observation/compare-observation-findings.js";
import {
  type AuditObservation,
  compareAuditObservations,
  createAuditObservation,
  isAuditObservation,
  observationSchemaVersion,
  readObservationEnvelope,
  ruleSetVersion,
} from "../observation/index.js";
import {
  appendObservationFile,
  readLatestObservation,
} from "./audit-observation-files.js";
import type {
  AppendMountedAuditObservationInput,
  MountedAuditHistory,
  ObservationPublisher,
  RecordedAuditObservation,
  RecordMountedAuditObservationInput,
} from "./types.js";

export async function recordMountedAuditObservation(
  input: RecordMountedAuditObservationInput,
  publisher?: ObservationPublisher,
): Promise<RecordedAuditObservation> {
  const history = await readMountedAuditHistory(
    input.target,
    input.inventory.provenance,
  );
  const observation = createAuditObservation({
    target: {
      moduleCode: input.target.module,
      semester: input.target.semester,
      identity: input.target.moduleRoot,
    },
    inventory: input.inventory,
    findings: input.result.findings,
    observedAt: input.observedAt,
    contractVersion: input.contractVersion,
  });
  const comparison = compareAuditObservations(observation, history.previous);
  return await appendMountedAuditObservation(
    {
      target: input.target,
      observation,
      comparison,
      historyDiagnostics: history.diagnostics,
    },
    publisher,
  );
}

const observationFiles = {
  temporaryPrefix: ".observation-",
  missing: "No prior observation exists for this target.",
  interrupted: "An interrupted observation write was preserved for inspection.",
  unreadable: "Observation history is not readable valid JSON.",
  publicationFailed:
    "Observation could not be appended atomically; any temporary write was preserved.",
};

export async function readMountedAuditHistory(
  target: RecordMountedAuditObservationInput["target"],
  provenance: InventoryProvenance | undefined,
): Promise<MountedAuditHistory> {
  const corrupt = {
    kind: "corrupt-history" as const,
    message: "Observation history does not match the observation schema.",
  };
  return await readLatestObservation<AuditObservation>(
    observationDirectory(target),
    observationFiles,
    (value) => {
      const envelope = readObservationEnvelope(value);
      if (envelope === undefined) return corrupt;
      if (
        envelope.schemaVersion !== observationSchemaVersion ||
        envelope.ruleSetVersion !== ruleSetVersion ||
        envelope.target.identity !== target.moduleRoot ||
        envelope.target.moduleCode !== target.module ||
        envelope.target.semester !== target.semester
      ) {
        return {
          kind: "incompatible-history",
          message:
            "Observation history uses a different schema, rule set, or target identity.",
        };
      }
      if (!isAuditObservation(value)) return corrupt;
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

export async function appendMountedAuditObservation(
  input: AppendMountedAuditObservationInput,
  publisher?: ObservationPublisher,
): Promise<RecordedAuditObservation> {
  const historyDirectory = observationDirectory(input.target);
  const observationPath = await appendObservationFile(
    historyDirectory,
    input.observation,
    observationFiles,
    publisher,
  );
  return {
    observation: input.observation,
    observationPath,
    comparison: input.comparison,
    historyDiagnostics: input.historyDiagnostics,
  };
}

function observationDirectory(
  target: RecordMountedAuditObservationInput["target"],
): string {
  const targetKey = createHash("sha256")
    .update(target.moduleRoot)
    .digest("hex");
  return join(target.stateRoot, "observations", targetKey);
}
