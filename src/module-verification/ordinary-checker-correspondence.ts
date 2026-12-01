import { isRecord, nonEmptyString } from "../conformance/value-shape.js";
import type {
  CheckedFormalRecord,
  MathematicalReview,
} from "../controls/generated/module-verification-1.js";
import { readBinding } from "./evaluation-bytes.js";
import type { FixedAcceptanceFiles } from "./fixed-acceptance-files.js";
import { requireOrdinaryCorrespondenceObservation } from "./ordinary-correspondence-observation.js";
import { readOrdinaryObject } from "./ordinary-checker-proof.js";
import {
  type Binding,
  malformed,
  readJson,
  requireBinding,
  valueBinding,
} from "./packets.js";

export function requireOrdinaryCorrespondence(input: {
  files: FixedAcceptanceFiles;
  target: Binding;
  runClaim: Binding;
  runProof: Binding;
  source: Binding;
  record: CheckedFormalRecord;
  review: MathematicalReview;
  reviewContextId: string;
  inspection: Binding;
  hypotheses: readonly { name: string; type: string }[];
}) {
  const { files, target, source, record, review, inspection, hypotheses } =
    input;
  const judgment = readOrdinaryObject(
    files,
    record.correspondenceReview,
    "ordinary checker correspondence",
  );
  if (
    judgment.protocol !== "module-verification-ordinary-correspondence/1" ||
    judgment.accepted !== true ||
    !nonEmptyString(judgment.contextId) ||
    judgment.contextId === input.reviewContextId ||
    judgment.theorem !== record.theorem ||
    !Array.isArray(judgment.hypotheses) ||
    judgment.hypotheses.length !== hypotheses.length
  )
    malformed("The ordinary theorem lacks separately accepted correspondence.");
  const bindings = [
    ["ordinary correspondence request", target, judgment.request],
    [
      "ordinary correspondence exact claim",
      valueBinding(review.claim),
      judgment.claim,
    ],
    ["ordinary correspondence source", source, judgment.source],
    ["ordinary correspondence artifact", record.artifact, judgment.artifact],
    [
      "ordinary correspondence inspected theorem",
      inspection,
      judgment.inspection,
    ],
    [
      "ordinary correspondence exact statement",
      record.extractedStatement,
      judgment.statement,
    ],
  ] as const;
  for (const [subject, expected, observed] of bindings)
    requireBinding(subject, expected, readBinding(observed));
  const derivationBinding = readBinding(judgment.derivation);
  const invocation = readOrdinaryObject(
    files,
    readBinding(judgment.invocation),
    "ordinary correspondence invocation",
  );
  if (
    invocation.protocol !==
      "module-verification-ordinary-correspondence-invocation/1" ||
    invocation.contextId !== judgment.contextId ||
    invocation.transportFormat !== "codex-exec-jsonl/1" ||
    invocation.toolEvents !== 0
  )
    malformed(
      "The ordinary checker correspondence has no separate recorded context.",
    );
  for (const [subject, expected, raw] of [
    ["ordinary invocation request", target, invocation.request],
    ["ordinary invocation source", source, invocation.source],
    ["ordinary invocation artifact", record.artifact, invocation.artifact],
    ["ordinary invocation inspection", inspection, invocation.inspection],
    ["ordinary invocation response", derivationBinding, invocation.response],
  ] as const)
    requireBinding(subject, expected, readBinding(raw));
  const derivation = readJson(files.read(derivationBinding));
  if (
    !isRecord(derivation) ||
    derivation.accepted !== true ||
    !nonEmptyString(derivation.exactCorrespondence) ||
    !Array.isArray(derivation.acceptedAssumptions)
  )
    malformed("The ordinary checker has no accepted separate derivation.");
  requireOrdinaryCorrespondenceObservation({
    contextId: judgment.contextId,
    request: target,
    runClaim: input.runClaim,
    runProof: input.runProof,
    source,
    artifact: record.artifact,
    inspection,
    derivation,
    prompt: files.read(readBinding(invocation.prompt)),
    rawTransport: files.read(readBinding(invocation.transport)),
  });
  const assumptionIds = new Set<string>();
  for (const [index, hypothesis] of hypotheses.entries()) {
    const annotated: unknown = judgment.hypotheses[index];
    if (
      !isRecord(annotated) ||
      annotated.name !== hypothesis.name ||
      annotated.type !== hypothesis.type ||
      !nonEmptyString(annotated.assumptionId) ||
      assumptionIds.has(annotated.assumptionId) ||
      !review.assumptions.some(
        ({ id, status }) =>
          id === annotated.assumptionId && status !== "unresolved",
      )
    )
      malformed(
        "Ordinary checker hypotheses lack exact accepted assumption bindings.",
      );
    assumptionIds.add(annotated.assumptionId);
  }
  const assumptions = valueBinding([...assumptionIds]);
  requireBinding(
    "ordinary checker accepted assumptions",
    assumptions,
    valueBinding(record.acceptedAssumptions),
  );
  requireBinding(
    "ordinary correspondence assumption decision",
    assumptions,
    valueBinding(derivation.acceptedAssumptions),
  );
}
