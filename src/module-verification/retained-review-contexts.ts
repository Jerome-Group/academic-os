import type { Check } from "../controls/generated/module-verification-1.js";
import type { VerificationModule } from "./module.js";
import { readFixedIndividualReviewContexts } from "./individual-review-contexts.js";
import {
  type Binding,
  malformed,
  requireBinding,
  sameBinding,
  valueBinding,
} from "./packets.js";
import { InstalledVerificationReleaseOwner } from "./release.js";
import { loadRetainedRunProof } from "./retained-run-proof.js";

export async function inspectRetainedReviewContexts(
  input: Parameters<typeof loadRetainedRunProof>[0],
) {
  return (await readRetainedReviewContexts(await loadRetainedRunProof(input)))
    .report;
}

export async function readRetainedReviewContexts(
  retained: Awaited<ReturnType<typeof loadRetainedRunProof>>,
) {
  const { proof, report, files, requireCurrent } = retained;
  const runtime = () =>
    InstalledVerificationReleaseOwner.loadFixed().anchor.release;
  requireBinding(
    "retained verification release",
    runtime(),
    proof.runtimeRelease,
    "stale-input",
  );
  const contexts = readFixedIndividualReviewContexts();
  const missing = [];
  const verified: {
    check: string;
    request: Binding;
    response: Binding;
    contextManifest: Binding;
  }[] = [];
  const seen = new Set<string>();
  for (const result of proof.results) {
    if (
      result.kind !== "unmet" ||
      result.prerequisite.kind !== "missing-review"
    )
      continue;
    const { check, request } = result.prerequisite;
    if (seen.has(check)) malformed("Duplicate retained review request.");
    seen.add(check);
    const expectedPath =
      "requests/" + Buffer.from(check).toString("base64url") + ".json";
    const retained = files.get(expectedPath);
    if (!retained) malformed("A retained review request file is missing.");
    requireBinding("retained review request", request, retained.content);
    const context = contexts?.find(report.claim, request);
    if (
      !context ||
      context.check !== check ||
      !sameBinding(report.claim, context.runClaim) ||
      !sameBinding(report.proof, context.runProof) ||
      !sameBinding(report.inputManifest, context.inputManifest) ||
      !sameBinding(request, context.request)
    ) {
      missing.push({ check, request });
      continue;
    }
    verified.push({
      check,
      request,
      response: context.response,
      contextManifest: context.contextManifest,
    });
  }
  await requireCurrent();
  requireBinding(
    "retained verification release",
    proof.runtimeRelease,
    runtime(),
    "stale-input",
  );
  contexts?.requireCurrent();
  return {
    report: {
      kind:
        missing.length === 0 && verified.length > 0
          ? ("review-contexts-verified" as const)
          : ("review-contexts-unmet" as const),
      claim: report.claim,
      proof: report.proof,
      accepted: contexts?.accepted ?? null,
      verified,
      missing,
    },
    response: (module: VerificationModule, check: Check) => {
      const review = verified.find(({ check: id }) => id === check.id);
      if (!review) return undefined;
      requireBinding(
        "accepted review request",
        currentRequest(module, check),
        review.request,
      );
      const response = contexts?.readResponse(review.response);
      if (response)
        requireBinding(
          "accepted reviewer subject",
          review.request,
          response.review.reviewer.subject,
        );
      const contextId = contexts?.find(report.claim, review.request)?.contextId;
      return response && contextId
        ? { packet: response, contextId, ...review }
        : undefined;
    },
    requireCurrent: () => contexts?.requireCurrent(),
  };
}

function currentRequest(module: VerificationModule, check: Check): Binding {
  if (check.kind !== "assessment" && check.kind !== "mathematics")
    malformed("The compiled check does not require an independent review.");
  const ids = new Set(
    check.kind === "assessment"
      ? [
          check.submission.id,
          check.question.id,
          ...check.applicabilityDecisions.map(({ id }) => id),
        ]
      : [check.attempt.id, check.claim.source.id],
  );
  const decisions = module.packet.acceptedDecisions.filter(({ reference }) =>
    ids.has(reference.id),
  );
  for (const { subject } of decisions)
    if (subject.kind === "rubric-applicability")
      ids.add(subject.fragment.source.id);
  return valueBinding({
    protocol: "module-verification-review-request/1",
    check,
    module: module.selected.shape.head.module,
    inputManifest: module.inputBinding,
    observations: module.packet.observations.filter(({ reference }) =>
      ids.has(reference.id),
    ),
    decisions,
  });
}
