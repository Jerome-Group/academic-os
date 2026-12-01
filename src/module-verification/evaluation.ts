import {
  isRecord as record,
  nonEmptyString,
} from "../conformance/value-shape.js";
import type {
  AcceptedManifest,
  EvaluationReceipt,
  KitManifest,
  PublicationContract_1_FrozenBytes,
} from "../controls/generated/module-verification-1.js";
import {
  type Binding,
  binding,
  evaluationValidator,
  malformed,
  readBinding,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
} from "./evaluation-bytes.js";
import {
  type BoundEvaluationTrial,
  type FrozenEvaluationAuthority,
  frozenEvaluationCase,
  readCompletedInvocation,
  requireEvaluationRelease,
  requireExactTrials,
  requireTrialContext,
} from "./evaluation-trials.js";

const validManifest = evaluationValidator<AcceptedManifest>("AcceptedManifest");
const validReceipt =
  evaluationValidator<EvaluationReceipt>("EvaluationReceipt");
const validKitManifest = evaluationValidator<KitManifest>("KitManifest");

function parseAcceptedManifest(raw: Uint8Array): AcceptedManifest {
  const value = readJson(raw, "accepted evaluation manifest");
  if (!validManifest(value)) malformed("Invalid accepted evaluation manifest.");
  return value;
}

function parseReceipt(raw: Uint8Array): EvaluationReceipt {
  const value = readJson(raw, "evaluation receipt");
  if (!validReceipt(value)) malformed("Invalid evaluation receipt.");
  return value;
}

function bytes(value: PublicationContract_1_FrozenBytes): Uint8Array {
  const raw = Buffer.from(value.bytesBase64, "base64");
  requireBinding("embedded-evaluation-file", value, binding(raw));
  return raw;
}

function visitBindings(
  value: unknown,
  visit: (binding: Binding) => void,
): void {
  if (!value || typeof value !== "object") return;
  if ("byteLength" in value && "byteSha256" in value) {
    visit(
      readBinding({
        byteLength: value.byteLength,
        byteSha256: value.byteSha256,
      }),
    );
    return;
  }
  for (const child of Object.values(value)) visitBindings(child, visit);
}

function requireEvidenceIndex(
  subject: string,
  raw: Uint8Array,
  expected: readonly Binding[],
): void {
  const entries = readJson(raw, subject);
  if (!Array.isArray(entries))
    malformed(`${subject}: incomplete evaluation index.`);
  requireExactBindingMultiset(subject, expected, entries);
}

function requireExactBindingMultiset(
  subject: string,
  expected: readonly Binding[],
  observed: readonly unknown[],
): void {
  if (observed.length !== expected.length)
    malformed(`${subject}: incomplete evaluation index.`);
  const unmatched = [...expected];
  for (const value of observed) {
    const entry = readBinding(value);
    const match = unmatched.findIndex((needed) => sameBinding(needed, entry));
    if (match === -1)
      malformed(`${subject}: index differs from exact trial evidence.`);
    unmatched.splice(match, 1);
  }
}

function requireEvaluatedKitManifests(
  receipt: EvaluationReceipt,
  readEvidence: (binding: Binding) => Uint8Array,
): void {
  for (const { kit, files } of receipt.evaluatedKits) {
    const manifest = readJson(readEvidence(kit), "evaluated kit manifest");
    if (!validKitManifest(manifest))
      malformed("Invalid evaluated kit manifest.");
    requireBinding("evaluated-kit-manifest", kit, valueBinding(manifest));
    requireBinding(
      "evaluated-kit-runtime",
      receipt.runtimeRelease,
      manifest.runtimeRelease,
    );
    requireBinding(
      "evaluated-kit-files",
      valueBinding(manifest.files),
      valueBinding(files),
    );
    readEvidence(manifest.plan);
  }
}

export interface EvaluationAcceptanceOwner {
  acceptedEvaluation(): Binding | undefined;
  read(binding: Binding): Uint8Array;
}

export interface EvaluationEvidence {
  manifest: AcceptedManifest;
  receipt: EvaluationReceipt;
  binding: Binding;
}

export function loadAcceptedEvaluation(
  owner: EvaluationAcceptanceOwner,
): EvaluationEvidence | undefined {
  const accepted = owner.acceptedEvaluation();
  if (!accepted) return undefined;
  const read = (expected: Binding): Uint8Array => {
    const raw = owner.read(expected);
    requireBinding("owned-evaluation-file", expected, binding(raw));
    return raw;
  };
  const manifest = parseAcceptedManifest(read(accepted));
  const receipt = parseReceipt(read(manifest.receipt));
  requireBinding(
    "accepted-oracle",
    manifest.oracleManifest,
    receipt.oracleManifest,
  );
  requireBinding(
    "accepted-evaluation-release",
    manifest.runtimeRelease,
    receipt.runtimeRelease,
  );
  const embedded = new Map<string, Uint8Array>();
  for (const file of [
    ...receipt.reviewerInvocations,
    receipt.contextLineage,
    receipt.allowedInputs,
    receipt.actualToolReads,
    ...receipt.responses,
    receipt.scorerReport,
    ...receipt.checkerReports,
    manifest.acceptanceJudgment,
  ])
    embedded.set(file.content.byteSha256, bytes(file.content));
  const readEvidence = (expected: Binding): Uint8Array => {
    const raw = embedded.get(expected.byteSha256) ?? read(expected);
    requireBinding("evaluation-evidence", expected, binding(raw));
    return raw;
  };
  visitBindings(receipt, readEvidence);
  const freeze = readJson(readEvidence(receipt.freezeEvent), "freeze event");
  const oracle = readJson(
    readEvidence(receipt.oracleManifest),
    "oracle manifest",
  );

  if (
    !record(freeze) ||
    typeof freeze.sequence !== "number" ||
    !Number.isSafeInteger(freeze.sequence) ||
    freeze.sequence < 0 ||
    !record(oracle) ||
    !Array.isArray(oracle.cases) ||
    oracle.cases.length !== 24
  )
    malformed("Evaluation lacks exact frozen reference closure.");
  const executionPolicyBinding = readBinding(oracle.executionPolicy);
  const executionPolicy = readJson(
    readEvidence(executionPolicyBinding),
    "execution policy",
  );
  if (
    !record(executionPolicy) ||
    executionPolicy.protocol !== "module-review-execution-policy/1" ||
    !Array.isArray(executionPolicy.reviewerConfigurations) ||
    executionPolicy.reviewerConfigurations.length === 0
  )
    malformed("Frozen evaluation execution policy is absent.");
  requireBinding(
    "frozen-execution-policy",
    executionPolicyBinding,
    readBinding(freeze.executionPolicy),
  );
  requireBinding(
    "frozen-oracle-manifest",
    receipt.oracleManifest,
    readBinding(freeze.oracleManifest),
  );
  const reviewerConfigurations = executionPolicy.reviewerConfigurations.map(
    (configuration) => {
      if (
        !record(configuration) ||
        !nonEmptyString(configuration.model) ||
        !nonEmptyString(configuration.effort)
      )
        malformed("Invalid frozen reviewer configuration.");
      return { model: configuration.model, effort: configuration.effort };
    },
  );
  const authority: FrozenEvaluationAuthority = {
    freezeSequence: freeze.sequence,
    freezeEvent: receipt.freezeEvent,
    oracleManifest: receipt.oracleManifest,
    executionPolicy: executionPolicyBinding,
    reviewerConfigurations,
    runtimeRelease: receipt.runtimeRelease,
  };
  const ids = new Set<string>(),
    contexts = new Set<string>(),
    families = new Map<string, Set<string>>();
  for (const entry of oracle.cases) {
    if (
      !record(entry) ||
      typeof entry.id !== "string" ||
      typeof entry.family !== "string" ||
      (entry.member !== "valid" && entry.member !== "flawed") ||
      ids.has(entry.id)
    )
      malformed("Invalid frozen paired reference case.");
    ids.add(entry.id);
    const pair = families.get(entry.family) ?? new Set<string>();
    pair.add(entry.member);
    families.set(entry.family, pair);
  }
  if (
    families.size !== 12 ||
    [...families.values()].some((pair) => pair.size !== 2)
  )
    malformed("Evaluation must cover twelve complete paired families.");
  if (
    receipt.reviewerInvocations.length !== 24 ||
    receipt.responses.length !== 24 ||
    receipt.checkerReports.length !== 3
  )
    malformed("Evaluation counts differ from the frozen 24 plus 3 protocol.");
  const trials: BoundEvaluationTrial[] = [];
  const frozenCases = oracle.cases.map(frozenEvaluationCase);
  requireEvaluationRelease({
    policyRuntimeRelease: executionPolicy.runtimeRelease,
    policyKits: executionPolicy.evaluatedKits,
    runtimeRelease: receipt.runtimeRelease,
    receiptKits: receipt.evaluatedKits.map((entry) => entry.kit),
    manifestKits: manifest.evaluatedKits,
    caseKits: frozenCases.map((entry) => entry.kit),
  });
  requireEvaluatedKitManifests(receipt, readEvidence);
  requireExactBindingMultiset(
    "reference derivation index",
    frozenCases.map((entry) => entry.referenceDerivation),
    receipt.referenceDerivations,
  );
  const frozenCasesById = new Map(
    frozenCases.map((entry) => [entry.id, entry]),
  );
  for (const invocation of receipt.reviewerInvocations) {
    const { trial, contextId, frozen } = readCompletedInvocation({
      raw: bytes(invocation.content),
      authority,
      frozenCases: frozenCasesById,
      previousContextIds: contexts,
    });
    contexts.add(contextId);
    readEvidence(trial.response);
    readEvidence(trial.separateDerivation);
    requireTrialContext({
      trial,
      frozen,
      contextId,
      context: readJson(
        readEvidence(trial.contextManifest),
        "reviewer context",
      ),
      reads: readJson(readEvidence(trial.actualToolReads), "tool reads"),
      allowed: readJson(readEvidence(frozen.allowedInputs), "allowed inputs"),
      verifyAllowedFile: readEvidence,
    });
    trials.push(trial);
  }
  requireEvidenceIndex(
    "context lineage index",
    readEvidence(receipt.contextLineage.content),
    trials.map((trial) => trial.contextManifest),
  );
  requireEvidenceIndex(
    "allowed inputs index",
    readEvidence(receipt.allowedInputs.content),
    frozenCases.map((entry) => entry.allowedInputs),
  );
  requireEvidenceIndex(
    "actual tool reads index",
    readEvidence(receipt.actualToolReads.content),
    trials.map((trial) => trial.actualToolReads),
  );
  const scores = readJson(bytes(receipt.scorerReport.content), "scorer report");
  requireExactTrials({
    cases: frozenCases,
    trials,
    scores,
    responseBindings: receipt.responses.map((file) =>
      binding(bytes(file.content)),
    ),
  });
  const checkerOutcomes = ["formal-checked", "failed", "unmet"];
  if (
    !receipt.checkerReports.every((file, index) => {
      const report = readJson(bytes(file.content), "checker report");
      return record(report) && report.outcome === checkerOutcomes[index];
    })
  )
    malformed(
      "Actual checker reports must preserve valid, corrupt and missing-import outcomes in order.",
    );
  const judgment = readJson(
    bytes(manifest.acceptanceJudgment.content),
    "acceptance judgment",
  );
  if (
    !record(judgment) ||
    judgment.accepted !== true ||
    judgment.contextSeparationAccepted !== true ||
    judgment.referencesIndependentlyAdjudicated !== true ||
    judgment.allFrozenRequirementsPassed !== true
  )
    malformed("Coordinator evaluation acceptance is absent.");
  return { manifest, receipt, binding: accepted };
}
