import { digest } from "../../controls/canonical-json.js";
import type { RecordRequest } from "../activate-module-records.js";
import { observeReviewedContext } from "./review-module-context.js";

export async function proposeContextRecords(
  input: RecordRequest & { candidatePath: string },
) {
  const { report, candidate, selector } = await observeReviewedContext(input);
  if (report.outcome === "refused") return report;
  if (report.outcome === "needs-review" || !candidate || !selector)
    return {
      schemaVersion: 1,
      outcome: "refused" as const,
      code: "candidate-unresolved",
    };

  const provenance = {
    identity: selector.identity,
    source: candidate.source,
    evidence: candidate.evidence,
  };
  const terms = {
    schemaVersion: 1,
    kind: "module-context-terms",
    ...provenance,
    terms: candidate.terms,
  };
  const decisions = {
    schemaVersion: 1,
    kind: "module-context-decisions",
    ...provenance,
    decisions: candidate.decisions,
  };
  const proposal = {
    schemaVersion: 1,
    kind: "module-context-records-proposal",
    authority: "unadmitted" as const,
    target: candidate.target,
    base: {
      selectorSha256: candidate.authority.selectorSha256,
      selector,
    },
    source: candidate.source,
    spans: candidate.spans,
    evidence: candidate.evidence,
    previewSha256: report.previewSha256,
    candidateSha256: report.candidateSha256,
    records: {
      terms: { sha256: digest(terms), record: terms },
      decisions: { sha256: digest(decisions), record: decisions },
    },
  };
  return {
    ...proposal,
    outcome: "proposed" as const,
    proposalSha256: digest(proposal),
  };
}
