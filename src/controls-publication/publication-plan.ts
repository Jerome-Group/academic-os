import { validateControlTransition } from "../controls/index.js";
import {
  decodeBundle,
  generationFiles,
  type QualifiedPublicationInputs,
  requireGeneratedBundleExpectedHead,
} from "./bundle.js";
import type { Candidate } from "./candidate.js";
import { digest, freezeBytes, thawBytes } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  ExpectedHead,
  PublicationPlan,
} from "./generated/publication-contract-1.js";
import { reservePublicationCompletion } from "./generated-completion.js";
import { resolveExpectedHead } from "./publication-reader.js";
import type { PublicationStore } from "./store.js";

type PlanInput = {
  candidateId: string;
  requestId: string;
  expectedHead: ExpectedHead;
  bundleBytes: Uint8Array;
  releaseDigest: string;
};

function publicationBinding(input: PlanInput): PublicationPlan["binding"] {
  return {
    candidateId: input.candidateId,
    requestId: input.requestId,
    expectedHead: input.expectedHead,
    inputBytes: freezeBytes(input.bundleBytes),
    releaseDigest: input.releaseDigest,
    effect: "private-generated-controls/1",
  };
}

function priorPlan(
  store: PublicationStore,
  binding: PublicationPlan["binding"],
): PublicationPlan | undefined {
  const prior = store
    .records()
    .find(
      (record): record is PublicationPlan =>
        record.kind === "publication-plan" &&
        record.binding.requestId === binding.requestId,
    );
  if (
    store
      .records()
      .some(
        (record) =>
          record.kind === "candidate-reserved" &&
          record.binding.requestId === binding.requestId,
      )
  )
    refuse(
      "request-conflict",
      "Request identity belongs to candidate creation.",
    );
  if (prior && digest(prior.binding) !== digest(binding))
    refuse("request-conflict", "Publication request identity was rebound.");
  return prior;
}

export function retainedPlan(
  store: PublicationStore,
  input: PlanInput,
): PublicationPlan | undefined {
  return priorPlan(store, publicationBinding(input));
}

export function freezePlan(
  store: PublicationStore,
  candidate: Candidate,
  input: PlanInput,
  qualified?: QualifiedPublicationInputs,
): PublicationPlan {
  const binding = publicationBinding(input);
  const prior = priorPlan(store, binding);
  if (prior) return prior;
  const bundle = decodeBundle(input.bundleBytes, candidate.admission.aggregate);
  requireGeneratedBundleExpectedHead(bundle, input.expectedHead);
  const previousHead = resolveExpectedHead(
    store,
    candidate,
    input.expectedHead,
  );
  const previous =
    previousHead.kind === "selected"
      ? store
          .records()
          .find(
            (record): record is PublicationPlan =>
              record.kind === "publication-plan" &&
              record.generationId === previousHead.generationId &&
              record.binding.candidateId === input.candidateId,
          )
      : undefined;
  if (previousHead.kind === "selected" && !previous)
    refuse("unowned-output", "Owned predecessor has no retained plan.");
  const observations = (files: PublicationPlan["files"]) => ({
    moduleCode: candidate.admission.aggregate.moduleCode,
    files: files.map((file) => ({
      kind: "file" as const,
      path: file.path,
      bytes: thawBytes(file.bytes),
    })),
  });
  const issues = validateControlTransition({
    before: previous ? observations(previous.files) : undefined,
    proposed: observations(
      generationFiles(
        bundle,
        candidate.admission.aggregate,
        "transition-validation-only",
        qualified,
      ),
    ),
    request: {
      candidateId: input.candidateId,
      requestId: input.requestId,
      releaseDigest: input.releaseDigest,
    },
  });
  if (issues.length)
    refuse(
      issues.some((issue) => issue.code === "unsupported-effect")
        ? "unsupported-effect"
        : "evidence-mismatch",
      issues.map((issue) => issue.evidence).join(" "),
    );
  const generationId = `generation-${digest({ encoding: "academic-os-publication-request/1", binding, admission: digest(candidate.admission), previousHead })}`;
  const plan: PublicationPlan = {
    schemaVersion: 1,
    kind: "publication-plan",
    encoding: "academic-os-publication-json/1",
    planId: `plan-${digest(binding)}`,
    binding,
    aggregate: candidate.admission.aggregate,
    admissionByteSha256: digest(candidate.admission),
    root: candidate.admission.root.object,
    previousHead,
    generationId,
    files: generationFiles(
      bundle,
      candidate.admission.aggregate,
      generationId,
      qualified,
    ),
    ...(bundle.schemaVersion === 4
      ? { namedArtifactPlacements: bundle.namedArtifactPlacements }
      : {}),
    nativeArtifactEffects: [],
  };
  store.preflightRecord(plan);
  reservePublicationCompletion(store, plan, true);
  store.append(plan);
  return plan;
}
