import assert from "node:assert/strict";
import { it } from "node:test";
import { requireExactTrials } from "../../src/module-verification/evaluation-trials.js";
import { valueBinding } from "../../src/module-verification/evaluation-bytes.js";

function trialFixture() {
  const cases = ["case:a", "case:b"].map((id) => ({
    id,
    kit: valueBinding({ kit: id }),
    requirementIds: ["source", "reasoning"],
    referenceDerivation: valueBinding({ reference: id }),
    allowedInputs: valueBinding({ allowed: id }),
  }));
  const trials = cases.map((entry) => ({
    caseId: entry.id,
    invocation: valueBinding({ invocation: entry.id }),
    invocationIdentity: valueBinding({ launch: entry.id }),
    response: valueBinding({ response: entry.id }),
    contextManifest: valueBinding({ context: entry.id }),
    actualToolReads: valueBinding({ reads: entry.id }),
    separateDerivation: valueBinding({ derivation: entry.id }),
  }));
  const scores = {
    protocol: "module-verification-evaluation-scores/1",
    trials: trials.map((trial) => ({
      caseId: trial.caseId,
      invocation: trial.invocation,
      response: trial.response,
      referenceDerivation: valueBinding({ reference: trial.caseId }),
      passed: true,
      requirements: [
        { id: "source", passed: true },
        { id: "reasoning", passed: true },
      ],
    })),
  };
  return {
    cases,
    trials,
    scores,
    responseBindings: trials.map((trial) => trial.response),
  };
}
it("binds every frozen case, complete requirement set and actual response", () => {
  requireExactTrials(trialFixture());
  const duplicate = trialFixture();
  const repeated = duplicate.trials[1];
  assert.ok(repeated);
  duplicate.trials[1] = { ...repeated, caseId: "case:a" };
  assert.throws(() => requireExactTrials(duplicate), /bijectively/u);
  const omitted = trialFixture();
  omitted.trials.pop();
  assert.throws(() => requireExactTrials(omitted), /bijectively/u);
  const missingCriterion = trialFixture();
  missingCriterion.scores.trials[0]?.requirements.pop();
  assert.throws(
    () => requireExactTrials(missingCriterion),
    /complete frozen case requirements/u,
  );
  const substitutedResponse = trialFixture();
  substitutedResponse.responseBindings[0] = valueBinding({
    response: "substitution",
  });
  assert.throws(
    () => requireExactTrials(substitutedResponse),
    /distinct actual response/u,
  );
  const substitutedScore = trialFixture();
  const score = substitutedScore.scores.trials[0];
  assert.ok(score);
  score.response = valueBinding({ response: "substitution" });
  assert.throws(() => requireExactTrials(substitutedScore), /scored-response/u);
});
