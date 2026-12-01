import { fileURLToPath } from "node:url";
import { isRecord } from "../conformance/value-shape.js";
import type {
  Check,
  IndividualReviewAcceptance,
  ManifestEntry,
  Observation,
  ReviewPacket,
} from "../controls/generated/module-verification-1.js";
import { assessmentProblems } from "../controls/verification-reviews.js";
import { FixedAcceptanceFiles } from "./fixed-acceptance-files.js";
import {
  type Binding,
  binding,
  malformed,
  parseVerification,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
} from "./packets.js";

const fixedRoot = fileURLToPath(
  new URL(
    "../../../module-verification-individual-review-acceptance",
    import.meta.url,
  ),
);
type AcceptedReview = IndividualReviewAcceptance["reviews"][number];

function record(raw: Uint8Array, subject: string) {
  const value = readJson(raw);
  if (!isRecord(value)) malformed("Invalid " + subject + ".");
  requireBinding(subject, valueBinding(value), binding(raw));
  return value;
}

function requireReviewedObservation(
  observations: readonly Observation[],
  target: { reference: Observation["reference"]; bytes: Binding },
) {
  const observed = observations.find(
    ({ reference }) =>
      reference.kind === target.reference.kind &&
      reference.id === target.reference.id,
  );
  if (!observed) malformed("The individual review source was not retained.");
  const expected =
    observed.origin.kind === "extracted"
      ? observed.origin.original
      : observed.file.content;
  requireBinding("individual review source bytes", expected, target.bytes);
}

function verifyReview(files: FixedAcceptanceFiles, accepted: AcceptedReview) {
  const request = record(
    files.read(accepted.request),
    "individual review request",
  );
  if (
    request.protocol !== "module-verification-review-request/1" ||
    !Array.isArray(request.observations)
  )
    malformed("Invalid individual review request.");
  const check = parseVerification<Check>(request.check, "Check");
  const inputManifest = parseVerification<Binding>(
    request.inputManifest,
    "ByteBinding",
  );
  const observations = request.observations.map((value) =>
    parseVerification<Observation>(value, "Observation"),
  );
  const response = parseVerification<ReviewPacket>(
    record(files.read(accepted.response), "individual review response"),
    "ReviewPacket",
  );
  if (response.kind !== check.kind || response.check !== check.id)
    malformed("The individual review response targets another check.");
  if (response.kind === "mathematics" && response.review.check !== check.id)
    malformed("The mathematical review targets another check.");
  if (check.kind === "mathematics" && response.kind === "mathematics") {
    requireBinding(
      "mathematical review claim",
      valueBinding(check.claim),
      valueBinding(response.review.claim),
    );
    requireBinding(
      "mathematical review attempt",
      valueBinding(check.attempt),
      valueBinding(response.review.attempt.reference),
    );
    requireReviewedObservation(observations, response.review.attempt);
  }
  if (check.kind === "assessment" && response.kind === "assessment") {
    requireBinding(
      "assessment review submission",
      valueBinding(check.submission),
      valueBinding(response.review.submission.reference),
    );
    requireBinding(
      "assessment review question",
      valueBinding(check.question),
      valueBinding(response.review.question.reference),
    );
    requireReviewedObservation(observations, response.review.submission);
    requireReviewedObservation(observations, response.review.question);
    const problems = assessmentProblems(response.review);
    if (problems.length) malformed(problems.join(" "));
  }

  const contextRaw = files.read(accepted.contextManifest);
  const context = record(contextRaw, "individual review context");
  if (
    typeof context.contextId !== "string" ||
    !/^[A-Za-z0-9._:-]{1,128}$/u.test(context.contextId)
  )
    malformed("Invalid individual review context identity.");
  const { contextId } = context;
  const runClaim = parseVerification<Binding>(context.runClaim, "ByteBinding");
  const runProof = parseVerification<Binding>(context.runProof, "ByteBinding");
  const related = {
    contextId,
    runClaim,
    runProof,
    request: accepted.request,
    response: accepted.response,
    actualToolReads: accepted.actualToolReads,
    separateDerivation: accepted.separateDerivation,
  };
  requireBinding(
    "individual review context tuple",
    valueBinding({
      protocol: "module-verification-individual-review-context/1",
      ...related,
    }),
    binding(contextRaw),
  );

  const rawReads = files.read(accepted.actualToolReads);
  const declaredReads = record(rawReads, "individual review tool reads");
  if (!Array.isArray(declaredReads.reads))
    malformed("Invalid individual review tool reads.");
  const permitted = observations.flatMap(({ file, origin }) =>
    origin.kind === "extracted" ? [file, origin.transcript] : [file],
  );
  const reads = declaredReads.reads.map((value) => {
    const read = parseVerification<ManifestEntry>(value, "ManifestEntry");
    if (
      !permitted.some(
        (file) =>
          file.path === read.path && sameBinding(file.content, read.binding),
      )
    )
      malformed("An individual review tool read has no exact request source.");
    return read;
  });
  requireBinding(
    "individual review tool read context",
    valueBinding({
      protocol: "module-verification-individual-review-tool-reads/1",
      contextId,
      request: accepted.request,
      reads,
    }),
    binding(rawReads),
  );

  const rawDerivation = files.read(accepted.separateDerivation);
  const derivation = record(rawDerivation, "individual review derivation");
  if (typeof derivation.reasoning !== "string" || !derivation.reasoning.trim())
    malformed("Missing individual review derivation.");
  requireBinding(
    "individual review derivation context",
    valueBinding({
      protocol: "module-verification-individual-review-derivation/1",
      contextId,
      request: accepted.request,
      reasoning: derivation.reasoning,
    }),
    binding(rawDerivation),
  );
  requireBinding(
    "individual review acceptance judgment",
    valueBinding({
      protocol: "module-verification-individual-review-judgment/1",
      ...related,
      contextManifest: accepted.contextManifest,
      contextSeparationAccepted: true,
      separateDerivationAccepted: true,
    }),
    binding(files.read(accepted.acceptedJudgment)),
  );
  return {
    check: check.id,
    contextId,
    runClaim,
    runProof,
    inputManifest,
    ...accepted,
  };
}

export function readFixedIndividualReviewContexts() {
  const files = FixedAcceptanceFiles.load({
    root: fixedRoot,
    protocol: "module-verification-individual-review-custody/1",
    anchorSubject: "fixed individual review custody anchor",
  });
  const selected = files?.accepted;
  if (!files || !selected) {
    files?.requireCurrent();
    return undefined;
  }
  const manifest = parseVerification<IndividualReviewAcceptance>(
    record(files.read(selected), "individual review acceptance manifest"),
    "IndividualReviewAcceptance",
  );
  const contexts = new Set<string>();
  const requests = new Map<string, ReturnType<typeof verifyReview>>();
  for (const entry of manifest.reviews) {
    const review = verifyReview(files, entry);
    const key = reviewKey(review.runClaim, entry.request);
    if (requests.has(key) || contexts.has(review.contextId))
      malformed("Duplicate individual review request or context identity.");
    requests.set(key, review);
    contexts.add(review.contextId);
  }
  files.requireCurrent();
  return {
    accepted: selected,
    find: (claim: Binding, request: Binding) =>
      requests.get(reviewKey(claim, request)),
    readResponse: (response: Binding) =>
      parseVerification<ReviewPacket>(
        record(files.read(response), "individual review response"),
        "ReviewPacket",
      ),
    requireCurrent: () => files.requireCurrent(),
  };
}

function reviewKey(claim: Binding, request: Binding) {
  return claim.byteSha256 + ":" + request.byteSha256;
}
