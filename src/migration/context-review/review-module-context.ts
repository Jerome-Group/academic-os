import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../../controls/canonical-json.js";
import type { RecordRequest } from "../activate-module-records.js";
import {
  type ContextSourceObservation,
  projectContextPreview,
} from "../context-preview-projection.js";
import type { ContextSpan } from "../context-preview-spans.js";
import { observeModuleContext } from "../preview-module-context.js";
import {
  parseContextReviewCandidate,
  readContextReviewCandidate,
} from "./candidate.js";
import type { ModuleContextReview } from "./generated/module-context-review-1.js";

type ByteRange = Pick<ContextSpan, "startByte" | "endByte">;

type ReviewInput = RecordRequest & { candidatePath: string };

export async function reviewModuleContext(input: ReviewInput) {
  const captured = await observeContextReviewInputs(input);
  return "report" in captured
    ? captured.report
    : bindContextReview(captured).report;
}

export interface ContextProposalInput extends ContextSourceObservation {
  readonly target: ContextSourceObservation["target"] & {
    readonly academicYear: string;
  };
  readonly candidateBytes: Uint8Array;
}

export async function observeContextProposalInputs(input: ReviewInput) {
  const captured = await observeContextReviewInputs(input);
  if ("report" in captured) return captured;
  const { source, review } = captured;
  if (!("observation" in source)) return { report: source.report };
  return {
    files: source.observation.files,
    target: {
      ...source.observation.target,
      academicYear: source.report.target.academicYear,
    },
    candidateBytes: review.bytes,
  };
}

export function reviewObservedContext(input: ContextProposalInput) {
  const prepared = prepareContextReview(
    parseContextReviewCandidate(input.candidateBytes),
  );
  if ("report" in prepared) return prepared;
  if (typeof input.target?.academicYear !== "string")
    return refuse("definition-mismatch");
  return bindContextReview({
    review: prepared,
    source: projectContextPreview(input),
  });
}

async function observeContextReviewInputs(input: ReviewInput) {
  const prepared = prepareContextReview(
    await readContextReviewCandidate(input.candidatePath),
  );
  if ("report" in prepared) return prepared;
  return { review: prepared, source: await observeModuleContext(input) };
}

function prepareContextReview(
  read: Awaited<ReturnType<typeof readContextReviewCandidate>>,
) {
  if (read.kind === "unreadable") return refuse("candidate-unreadable");
  if (read.kind === "invalid") return refuse("candidate-schema");
  const { candidate, bytes } = read;
  const graph = reviewGraph(candidate);
  if (graph === undefined) return refuse("candidate-graph");
  return { candidate, bytes, graph };
}

type PreparedReview = Exclude<
  ReturnType<typeof prepareContextReview>,
  ReturnType<typeof refuse>
>;

function bindContextReview({
  review: { candidate, bytes, graph },
  source,
}: {
  readonly review: PreparedReview;
  readonly source: ReturnType<typeof projectContextPreview>;
}) {
  const { report: preview } = source;
  const selector = "selector" in source ? source.selector : undefined;
  if (preview.outcome === "refused")
    return { kind: "refused" as const, report: preview };
  if (
    !selector ||
    preview.authority.kind !== "selected" ||
    preview.target.contractVersion !== 9
  )
    return refuse("requires-selected-contract-9");
  if (
    candidate.previewSha256 !== preview.planSha256 ||
    !isDeepStrictEqual(candidate.target, preview.target) ||
    !isDeepStrictEqual(candidate.authority, preview.authority) ||
    !isDeepStrictEqual(candidate.source, preview.source)
  )
    return refuse("stale-preview");

  if (!coversPreview(candidate, preview.spans, graph))
    return refuse("candidate-spans");
  const unresolved = candidate.spans.filter(
    ({ kind }) => kind === "unresolved",
  ).length;
  return {
    kind: "bound" as const,
    report: {
      schemaVersion: 1,
      outcome:
        unresolved === 0 ? ("validated" as const) : ("needs-review" as const),
      authority: "unadmitted" as const,
      previewSha256: preview.planSha256,
      candidateSha256: sha256(bytes),
      counts: {
        terms: graph.terms.size,
        decisions: candidate.decisions.length,
        spans: candidate.spans.length,
        unresolved,
      },
    },
    candidate,
    selector,
  };
}

function reviewGraph({ terms, decisions, evidence }: ModuleContextReview) {
  const termById = new Map(terms.map((term) => [term.id, term]));
  const decisionById = new Map(
    decisions.map((decision) => [decision.id, decision]),
  );
  const evidenceById = new Map(evidence.map((span) => [span.id, span]));
  if (
    termById.size !== terms.length ||
    decisionById.size !== decisions.length ||
    evidenceById.size !== evidence.length ||
    terms.some((term) => !decisionById.has(term.decision.id)) ||
    decisions.some(({ status }) => status !== "proposed")
  )
    return undefined;
  const items = [...terms, ...decisions];
  const mentionedEvidence = new Set(
    items.flatMap((item) => item.evidence.map(({ id }) => id)),
  );
  if (
    mentionedEvidence.size !== evidenceById.size ||
    [...mentionedEvidence].some((id) => !evidenceById.has(id)) ||
    terms.some((term) => term.supersedes.some(({ id }) => !termById.has(id))) ||
    decisions.some((decision) =>
      decision.supersedes.some(({ id }) => !decisionById.has(id)),
    ) ||
    hasSupersessionCycle(items)
  )
    return undefined;
  return { terms: termById, decisions: decisionById, evidence: evidenceById };
}

function hasSupersessionCycle(
  items: readonly { id: string; supersedes: readonly { id: string }[] }[],
) {
  const successors = new Map(
    items.map(({ id, supersedes }) => [id, supersedes]),
  );
  const remainingReferences = new Map(items.map(({ id }) => [id, 0]));
  for (const { supersedes } of items)
    for (const { id } of supersedes)
      remainingReferences.set(id, (remainingReferences.get(id) ?? 0) + 1);
  const ready = items
    .filter(({ id }) => remainingReferences.get(id) === 0)
    .map(({ id }) => id);
  let visited = 0;
  while (ready.length > 0) {
    const current = ready.pop();
    if (current === undefined) break;
    visited += 1;
    for (const { id } of successors.get(current) ?? []) {
      const count = (remainingReferences.get(id) ?? 0) - 1;
      remainingReferences.set(id, count);
      if (count === 0) ready.push(id);
    }
  }
  return visited !== items.length;
}

function coversPreview(
  candidate: ModuleContextReview,
  sources: readonly ContextSpan[],
  graph: NonNullable<ReturnType<typeof reviewGraph>>,
) {
  if (candidate.spans.length !== sources.length) return false;
  const used = new Set<string>();
  const evidenceRanges = new Set(
    sources
      .filter(({ kind }) => kind === "term-candidate" || kind === "unresolved")
      .map(rangeKey),
  );
  if (
    [...graph.evidence.values()].some(
      (span) => !evidenceRanges.has(rangeKey(span)),
    )
  )
    return false;
  let nextByte = 0;
  for (const [index, span] of candidate.spans.entries()) {
    const source = sources[index];
    if (
      source === undefined ||
      !sameRange(span, source) ||
      span.startByte !== nextByte ||
      span.endByte <= nextByte
    )
      return false;
    nextByte = span.endByte;
    if (source.kind !== "term-candidate") {
      if (span.kind !== source.kind) return false;
      continue;
    }
    if (span.kind === "unresolved") continue;
    if (span.kind !== "term" || used.has(span.termId)) return false;
    const term = graph.terms.get(span.termId);
    const decision = term && graph.decisions.get(term.decision.id);
    if (
      term === undefined ||
      decision === undefined ||
      term.term !== source.term ||
      term.meaning !== source.meaning ||
      !term.evidence.some(({ id }) => {
        const evidence = graph.evidence.get(id);
        return evidence !== undefined && sameRange(evidence, source);
      })
    )
      return false;
    used.add(span.termId);
  }
  return (
    nextByte === candidate.source.byteLength && used.size === graph.terms.size
  );
}

function sameRange(left: ByteRange, right: ByteRange) {
  return left.startByte === right.startByte && left.endByte === right.endByte;
}

function rangeKey({ startByte, endByte }: ByteRange) {
  return `${startByte}:${endByte}`;
}

function refuse(code: string) {
  return {
    kind: "refused" as const,
    report: { schemaVersion: 1, outcome: "refused" as const, code },
  };
}
