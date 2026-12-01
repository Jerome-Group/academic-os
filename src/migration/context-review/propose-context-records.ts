import { digest } from "../../controls/canonical-json.js";
import type { RecordRequest } from "../activate-module-records.js";
import {
  type ContextProposalInput,
  observeContextProposalInputs,
  reviewObservedContext,
} from "./review-module-context.js";

export async function proposeContextRecords(
  input: RecordRequest & { candidatePath: string },
) {
  const captured = await observeContextProposalInputs(input);
  if ("report" in captured) return captured.report;
  return compileContextRecordProposal(captured);
}

export function compileContextRecordProposal(input: ContextProposalInput) {
  const reviewed = reviewObservedContext(input);
  if (reviewed.kind === "refused") return reviewed.report;
  const { report, candidate, selector } = reviewed;
  if (report.outcome === "needs-review")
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
