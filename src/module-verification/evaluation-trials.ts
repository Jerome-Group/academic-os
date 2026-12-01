import {
  isRecord as record,
  nonEmptyString,
} from "../conformance/value-shape.js";
import {
  type Binding,
  binding,
  malformed,
  readBinding,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
} from "./evaluation-bytes.js";

export interface FrozenEvaluationAuthority {
  freezeSequence: number;
  freezeEvent: Binding;
  oracleManifest: Binding;
  executionPolicy: Binding;
  reviewerConfigurations: readonly { model: string; effort: string }[];
  runtimeRelease: Binding;
}

export function prepareEvaluationInvocation(input: {
  launch: unknown;
  authority: FrozenEvaluationAuthority;
  frozen: FrozenEvaluationCase;
  previousContextIds: ReadonlySet<string>;
}): { contextId: string; identity: Binding } {
  const { launch, authority, frozen, previousContextIds } = input;
  if (
    !record(launch) ||
    launch.caseId !== frozen.id ||
    !nonEmptyString(launch.contextId) ||
    previousContextIds.has(launch.contextId) ||
    typeof launch.sequence !== "number" ||
    !Number.isSafeInteger(launch.sequence) ||
    launch.sequence <= authority.freezeSequence ||
    !authority.reviewerConfigurations.some(
      ({ model, effort }) => launch.model === model && launch.effort === effort,
    )
  )
    malformed(
      "Reviewer invocation lacks frozen case, fresh context, accepted execution policy or causal ordering.",
    );
  const kit = readBinding(launch.kit);
  const runtimeRelease = readBinding(launch.runtimeRelease);
  requireBinding("invocation-kit", frozen.kit, kit);
  requireBinding(
    "invocation-runtime",
    authority.runtimeRelease,
    runtimeRelease,
  );
  return {
    contextId: launch.contextId,
    identity: valueBinding({
      protocol: "module-verification-pre-run-identity/1",
      caseId: launch.caseId,
      contextId: launch.contextId,
      sequence: launch.sequence,
      model: launch.model,
      effort: launch.effort,
      kit,
      runtimeRelease,
      freezeEvent: authority.freezeEvent,
      oracleManifest: authority.oracleManifest,
      executionPolicy: authority.executionPolicy,
      allowedInputs: frozen.allowedInputs,
    }),
  };
}

export function readCompletedInvocation(input: {
  raw: Uint8Array;
  authority: FrozenEvaluationAuthority;
  frozenCases: ReadonlyMap<string, FrozenEvaluationCase>;
  previousContextIds: ReadonlySet<string>;
}): {
  trial: BoundEvaluationTrial;
  contextId: string;
  frozen: FrozenEvaluationCase;
} {
  const value = readJson(input.raw, "completed invocation");
  if (
    !record(value) ||
    value.protocol !== "module-verification-evaluation-invocation/2" ||
    !record(value.launch) ||
    typeof value.launch.caseId !== "string"
  )
    malformed("Invalid completed reviewer invocation.");
  const frozen = input.frozenCases.get(value.launch.caseId);
  if (!frozen) malformed("Invocation selects a nonfrozen case.");
  const { contextId, identity } = prepareEvaluationInvocation({
    launch: value.launch,
    authority: input.authority,
    frozen,
    previousContextIds: input.previousContextIds,
  });
  requireBinding(
    "completed-invocation-identity",
    identity,
    readBinding(value.invocationIdentity),
  );
  return {
    frozen,
    contextId,
    trial: {
      caseId: frozen.id,
      invocation: binding(input.raw),
      invocationIdentity: identity,
      response: readBinding(value.response),
      contextManifest: readBinding(value.contextManifest),
      actualToolReads: readBinding(value.actualToolReads),
      separateDerivation: readBinding(value.separateDerivation),
    },
  };
}

export function requireEvaluationRelease(input: {
  policyRuntimeRelease: unknown;
  policyKits: unknown;
  runtimeRelease: Binding;
  receiptKits: readonly Binding[];
  manifestKits: readonly Binding[];
  caseKits: readonly Binding[];
}): void {
  requireBinding(
    "frozen-policy-runtime",
    input.runtimeRelease,
    readBinding(input.policyRuntimeRelease),
  );
  if (!Array.isArray(input.policyKits))
    malformed("Frozen policy lacks evaluated kit bindings.");
  const policyKits = input.policyKits.map((kit) => readBinding(kit));
  const key = (kit: Binding) => `${kit.byteLength}:${kit.byteSha256}`;
  const exercised = new Set(input.caseKits.map(key));
  for (const kits of [policyKits, input.receiptKits, input.manifestKits]) {
    if (
      !kits.length ||
      kits.length !== exercised.size ||
      new Set(kits.map(key)).size !== kits.length ||
      kits.some((kit) => !exercised.has(key(kit)))
    )
      malformed(
        "Frozen evaluated kit sets must exactly match the exercised kits.",
      );
  }
}
export interface FrozenEvaluationCase {
  id: string;
  kit: Binding;
  requirementIds: string[];
  referenceDerivation: Binding;
  allowedInputs: Binding;
}
export interface BoundEvaluationTrial {
  caseId: string;
  invocation: Binding;
  invocationIdentity: Binding;
  response: Binding;
  contextManifest: Binding;
  actualToolReads: Binding;
  separateDerivation: Binding;
}
export function frozenEvaluationCase(value: unknown): FrozenEvaluationCase {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    !Array.isArray(value.requirementIds) ||
    !value.requirementIds.length ||
    !value.requirementIds.every((id) => typeof id === "string") ||
    new Set(value.requirementIds).size !== value.requirementIds.length
  )
    malformed("Frozen case lacks distinct required condition IDs.");
  return {
    id: value.id,
    kit: readBinding(value.kit),
    requirementIds: value.requirementIds,
    referenceDerivation: readBinding(value.referenceDerivation),
    allowedInputs: readBinding(value.allowedInputs),
  };
}
export function requireExactTrials(input: {
  cases: readonly FrozenEvaluationCase[];
  trials: readonly BoundEvaluationTrial[];
  scores: unknown;
  responseBindings: readonly Binding[];
}): void {
  if (
    input.trials.length !== input.cases.length ||
    new Set(input.trials.map((trial) => trial.caseId)).size !==
      input.cases.length ||
    input.cases.some(
      (entry) => !input.trials.some((trial) => trial.caseId === entry.id),
    )
  )
    malformed("Reviewer invocations must bijectively cover every frozen case.");
  if (
    input.responseBindings.length !== input.trials.length ||
    input.trials.some(
      (trial) =>
        input.responseBindings.filter((response) =>
          sameBinding(trial.response, response),
        ).length !== 1,
    ) ||
    new Set(input.trials.map((trial) => trial.response.byteSha256)).size !==
      input.trials.length
  )
    malformed(
      "Response closure does not bind one distinct actual response per invocation.",
    );
  const scores = input.scores;
  if (
    !record(scores) ||
    scores.protocol !== "module-verification-evaluation-scores/1" ||
    !Array.isArray(scores.trials) ||
    scores.trials.length !== input.cases.length
  )
    malformed("Independent scores do not cover the frozen trial set.");
  const scored = new Set<string>();
  for (const score of scores.trials) {
    if (
      !record(score) ||
      typeof score.caseId !== "string" ||
      scored.has(score.caseId) ||
      score.passed !== true ||
      !Array.isArray(score.requirements)
    )
      malformed("Invalid or repeated scored case.");
    scored.add(score.caseId);
    const frozen = input.cases.find((entry) => entry.id === score.caseId),
      trial = input.trials.find((entry) => entry.caseId === score.caseId);
    if (!frozen || !trial)
      malformed("Scorer selected a case outside the frozen protocol.");
    const requiredIds = score.requirements.map((requirement) => {
      if (
        !record(requirement) ||
        typeof requirement.id !== "string" ||
        requirement.passed !== true
      )
        malformed("A frozen requirement failed or was not scored.");
      return requirement.id;
    });
    if (
      requiredIds.length !== frozen.requirementIds.length ||
      new Set(requiredIds).size !== requiredIds.length ||
      frozen.requirementIds.some((id) => !requiredIds.includes(id))
    )
      malformed(
        "Scorer requirement IDs differ from the complete frozen case requirements.",
      );
    requireBinding(
      "scored-invocation",
      trial.invocation,
      readBinding(score.invocation),
    );
    requireBinding(
      "scored-response",
      trial.response,
      readBinding(score.response),
    );
    requireBinding(
      "scored-reference",
      frozen.referenceDerivation,
      readBinding(score.referenceDerivation),
    );
  }
}
export function requireTrialContext(input: {
  trial: BoundEvaluationTrial;
  frozen: FrozenEvaluationCase;
  context: unknown;
  reads: unknown;
  allowed: unknown;
  contextId: string;
  verifyAllowedFile: (binding: Binding) => void;
}): void {
  const { context, reads, allowed, trial } = input;
  for (const [label, value] of [
    ["context", context],
    ["actual tool reads", reads],
    ["allowed inputs", allowed],
  ])
    if (!record(value) || value.caseId !== trial.caseId)
      malformed(`Trial ${label} does not bind its actual case.`);
  if (
    !record(context) ||
    context.contextId !== input.contextId ||
    !Array.isArray(context.parentContextIds) ||
    context.parentContextIds.length !== 0 ||
    !record(reads) ||
    !record(allowed)
  )
    malformed("Trial context is not the accepted fresh invocation context.");
  requireBinding(
    "context-invocation-identity",
    trial.invocationIdentity,
    readBinding(context.invocationIdentity),
  );
  requireBinding(
    "context-response",
    trial.response,
    readBinding(context.response),
  );
  requireBinding(
    "context-derivation",
    trial.separateDerivation,
    readBinding(context.separateDerivation),
  );
  requireBinding(
    "context-tool-reads",
    trial.actualToolReads,
    readBinding(context.actualToolReads),
  );
  requireBinding(
    "tool-read-invocation-identity",
    trial.invocationIdentity,
    readBinding(reads.invocationIdentity),
  );
  requireBinding(
    "tool-read-allowed-inputs",
    input.frozen.allowedInputs,
    readBinding(reads.allowedInputs),
  );
  if (!Array.isArray(reads.files) || !Array.isArray(allowed.files))
    malformed("Actual tool read and allowed input manifests are incomplete.");
  const accepted = allowed.files.map((entry) => {
    if (!record(entry) || typeof entry.path !== "string")
      malformed("Allowed input is malformed.");
    const binding = readBinding(entry.binding);
    input.verifyAllowedFile(binding);
    return { path: entry.path, binding };
  });
  for (const read of reads.files) {
    if (!record(read) || typeof read.path !== "string")
      malformed("Actual read is malformed.");
    const actual = readBinding(read.binding);
    if (
      !accepted.some(
        (entry) =>
          entry.path === read.path && sameBinding(entry.binding, actual),
      )
    )
      malformed("Reviewer read outside its exact allowed input manifest.");
  }
}
