import {
  compareObservationFindings,
  inventoriesCanBeCompared,
} from "./compare-observation-findings.js";
import { compareFindings, findingKey } from "./create-audit-observation.js";
import type { AuditObservation, ObservationComparison } from "./types.js";

export function compareAuditObservations(
  current: AuditObservation,
  previous?: AuditObservation,
): ObservationComparison {
  const compatible =
    previous !== undefined &&
    previous.schemaVersion === current.schemaVersion &&
    previous.ruleSetVersion === current.ruleSetVersion &&
    previous.target.identity === current.target.identity &&
    previous.target.moduleCode === current.target.moduleCode &&
    previous.target.semester === current.target.semester &&
    inventoriesCanBeCompared(
      current.inventory.provenance,
      previous.inventory.provenance,
    );
  return compareObservationFindings(
    current,
    compatible ? previous : undefined,
    findingKey,
    compareFindings,
  );
}
