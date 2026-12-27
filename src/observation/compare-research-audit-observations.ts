import {
  compareObservationFindings,
  inventoriesCanBeCompared,
} from "./compare-observation-findings.js";
import {
  compareResearchFindings,
  researchFindingKey,
} from "./create-research-audit-observation.js";
import type {
  ResearchAuditObservation,
  ResearchObservationComparison,
} from "./research-types.js";

export function compareResearchAuditObservations(
  current: ResearchAuditObservation,
  previous?: ResearchAuditObservation,
): ResearchObservationComparison {
  const compatible =
    previous !== undefined &&
    previous.schemaVersion === current.schemaVersion &&
    previous.ruleSetVersion === current.ruleSetVersion &&
    previous.target.identity === current.target.identity &&
    previous.target.projectKey === current.target.projectKey &&
    previous.target.profile === current.target.profile &&
    inventoriesCanBeCompared(
      current.inventory.provenance,
      previous.inventory.provenance,
    );
  return compareObservationFindings(
    current,
    compatible ? previous : undefined,
    researchFindingKey,
    compareResearchFindings,
  );
}
