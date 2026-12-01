import { sameBinding } from "./evaluation-bytes.js";
import { FixedEvaluationOwner } from "./evaluation-owner.js";
import { loadAcceptedEvaluation } from "./evaluation.js";
import { malformed, requireBinding, verificationProblem } from "./packets.js";
import { InstalledVerificationReleaseOwner } from "./release.js";

function evaluationStatus() {
  const { release: runtimeRelease } =
    InstalledVerificationReleaseOwner.loadFixed().anchor;
  const owner = FixedEvaluationOwner.load();
  const evaluation = owner && loadAcceptedEvaluation(owner);
  requireBinding(
    "installed verification release",
    runtimeRelease,
    InstalledVerificationReleaseOwner.loadFixed().anchor.release,
    "stale-input",
  );
  owner?.requireCurrent();
  if (!evaluation)
    return { kind: "evaluation-missing" as const, runtimeRelease };
  if (!sameBinding(runtimeRelease, evaluation.manifest.runtimeRelease))
    return {
      kind: "evaluation-stale" as const,
      expected: runtimeRelease,
      observed: evaluation.manifest.runtimeRelease,
    };
  return {
    kind: "evaluation-accepted" as const,
    runtimeRelease,
    acceptedEvaluation: evaluation.binding,
    evaluatedKits: evaluation.manifest.evaluatedKits,
  };
}

try {
  if (process.argv.length !== 2)
    malformed(
      "Usage: node dist/src/module-verification/evaluation-status-command.js",
    );
  const result = evaluationStatus();
  process.stdout.write(JSON.stringify(result) + "\n");
  if (result.kind !== "evaluation-accepted") process.exitCode = 2;
} catch (error) {
  process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
  process.exitCode = 2;
}
