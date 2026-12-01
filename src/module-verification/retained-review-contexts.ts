import { readFixedIndividualReviewContexts } from "./individual-review-contexts.js";
import { malformed, requireBinding, sameBinding } from "./packets.js";
import { InstalledVerificationReleaseOwner } from "./release.js";
import { loadRetainedRunProof } from "./retained-run-proof.js";

export async function inspectRetainedReviewContexts(
  input: Parameters<typeof loadRetainedRunProof>[0],
) {
  const { proof, report, files, requireCurrent } =
    await loadRetainedRunProof(input);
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
  const verified = [];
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
    kind:
      missing.length === 0 && verified.length > 0
        ? ("review-contexts-verified" as const)
        : ("review-contexts-unmet" as const),
    claim: report.claim,
    proof: report.proof,
    accepted: contexts?.accepted ?? null,
    verified,
    missing,
  };
}
