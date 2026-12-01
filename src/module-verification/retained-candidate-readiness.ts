import { compileModuleVerification } from "../controls/module-verification.js";
import type {
  Check,
  CheckResult,
  LogicalFile,
  Prerequisite,
  Readiness,
  ReviewPacket,
} from "../controls/generated/module-verification-1.js";
import { loadVerificationAdmission } from "./compile.js";
import { FixedEvaluationOwner } from "./evaluation-owner.js";
import { loadAcceptedEvaluation } from "./evaluation.js";
import type { VerificationModule } from "./module.js";
import { loadOrdinaryCheckerCustody } from "./ordinary-checker-custody.js";
import {
  bytes,
  malformed,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
} from "./packets.js";
import { requireRetainedAssessment } from "./retained-assessment-contract.js";
import { readRetainedReviewContexts } from "./retained-review-contexts.js";
import { loadRetainedRunProof } from "./retained-run-proof.js";

type Input = Parameters<typeof loadRetainedRunProof>[0];
type ObservedCheck = Extract<CheckResult, { kind: "observed" }>;

function requireObservation(
  check: Check,
  result: ObservedCheck,
  files: ReadonlyMap<string, LogicalFile>,
) {
  const prefix = "checks/" + Buffer.from(check.id).toString("base64url");
  if (check.kind === "build") {
    const evidence = [...files.values()].filter(({ path }) =>
      path.startsWith(prefix + "-"),
    );
    if (
      result.claim !== "build-executed" ||
      !["-pdf.pdf", "-recorder.fls", "-resources.json", "-commands.json"].every(
        (suffix) => files.has(prefix + suffix),
      ) ||
      evidence.length !== result.evidence.length ||
      result.evidence.some((item, index) => {
        const file = evidence[index];
        return !file || !sameBinding(file.content, item);
      })
    )
      malformed(
        "The retained build evidence does not match its declared check.",
      );
    return;
  }
  const observed = files.get(prefix + ".json");
  const expected =
    check.kind === "workflow" ? "pure-workflow-contract" : check.kind;
  if (
    check.kind === "assessment" ||
    check.kind === "mathematics" ||
    (check.kind === "workflow" && check.scope !== "pure-content-contract") ||
    result.claim !== expected ||
    !observed ||
    result.evidence.length !== 1 ||
    !sameBinding(observed.content, result.evidence[0])
  )
    malformed(
      "The retained observed result does not match its declared check.",
    );
}

function reviewPrerequisites(
  module: VerificationModule,
  check: Check,
  response: ReviewPacket,
  hasCheckedFormalArtifact: boolean,
): Prerequisite[] {
  if (check.id !== response.check || check.kind !== response.kind)
    malformed(
      "The accepted individual review does not match its declared check.",
    );
  if (check.kind === "mathematics" && response.kind === "mathematics") {
    const remaining: Prerequisite[] = [];
    if (response.review.verdict !== check.requiredVerdict)
      remaining.push({ kind: "incomplete-coverage", checks: [check.id] });
    if (
      check.requiredStrength === "checked-formal-artifact" &&
      !hasCheckedFormalArtifact
    )
      remaining.push({
        kind: "unavailable-tool",
        check: check.id,
        recipe: "lean4/1",
      });
    return remaining;
  }
  if (check.kind !== "assessment" || response.kind !== "assessment")
    malformed(
      "The accepted result is not an assessment or mathematical review.",
    );
  requireRetainedAssessment(module, check, response.review);
  const remaining: Prerequisite[] = [];
  let applicable = 0;
  for (const criterion of response.review.criteria) {
    if (criterion.applicability === "unresolved") {
      remaining.push({
        kind: "unresolved-applicability",
        check: check.id,
        fragment: criterion.fragment,
      });
    }
    if (criterion.applicability !== "applies") continue;
    applicable += 1;
    if (
      check.allocationRequirement === "allocated-numeric-score" &&
      (criterion.allocation.kind !== "numeric" ||
        criterion.allocation.estimate.kind !== "known")
    ) {
      remaining.push({
        kind: "allocation-required",
        check: check.id,
        criterion: criterion.id,
        required: "allocated-numeric-score",
      });
    }
  }
  if (
    applicable === 0 &&
    check.allocationRequirement === "allocated-numeric-score"
  )
    remaining.push({ kind: "incomplete-coverage", checks: [check.id] });
  return remaining;
}

export async function inspectRetainedCandidateReadiness(
  input: Input,
): Promise<Readiness> {
  const retained = await loadRetainedRunProof(input);
  const { proof, report, files } = retained;
  const stored = files.get("input.json");
  if (!stored) malformed("The retained candidate snapshot is missing.");
  const snapshot = readJson(bytes(stored.content));
  const admission = loadVerificationAdmission(snapshot);
  const compiled = compileModuleVerification(admission);
  if (compiled.kind !== "compiled") return compiled;
  const { kit } = compiled;
  requireBinding(
    "current retained verification kit",
    kit.digest,
    proof.kit,
    "stale-input",
  );
  requireBinding(
    "current retained verification input",
    admission.module.inputBinding,
    proof.inputManifest,
    "stale-input",
  );
  requireBinding(
    "current retained verification release",
    admission.release.binding,
    proof.runtimeRelease,
    "stale-input",
  );
  if (admission.module.packet.scope.kind !== proof.scope)
    malformed("The retained verification scope changed.");

  const contexts = await readRetainedReviewContexts(retained);
  const requiresFormal = kit.plan.checks.some(
    (check) =>
      check.kind === "mathematics" &&
      check.requiredStrength === "checked-formal-artifact",
  );
  const formal = requiresFormal ? loadOrdinaryCheckerCustody() : undefined;
  const checks = new Set(kit.plan.checks.map(({ id }) => id));
  const results = new Map<string, CheckResult>();
  for (const result of proof.results) {
    const check =
      result.kind === "unmet"
        ? "check" in result.prerequisite
          ? result.prerequisite.check
          : undefined
        : result.check;
    if (!check || !checks.has(check) || results.has(check))
      malformed(
        "The retained proof contains an unknown or duplicate check result.",
      );
    results.set(check, result);
  }

  const unmet: Prerequisite[] = [...kit.plan.prerequisites];
  const uncovered: string[] = [];
  for (const check of kit.plan.checks) {
    const result = results.get(check.id);
    const preflight = kit.plan.prerequisites.find(
      ({ check: id }) => id === check.id,
    );
    if (preflight) {
      if (result?.kind !== "unmet")
        malformed("The retained proof skipped an exact plan prerequisite.");
      requireBinding(
        "retained plan prerequisite",
        valueBinding(preflight),
        valueBinding(result.prerequisite),
      );
    } else if (!result || result.kind === "failed") {
      uncovered.push(check.id);
    } else if (result.kind === "observed") {
      requireObservation(check, result, files);
    } else if (result.kind === "unmet") {
      const request = result.prerequisite;
      const review =
        request.kind === "missing-review"
          ? contexts.response(admission.module, check)
          : undefined;
      if (!review) {
        unmet.push(request);
        continue;
      }
      const checked =
        check.kind === "mathematics" &&
        check.requiredStrength === "checked-formal-artifact" &&
        review.packet.kind === "mathematics" &&
        formal?.checked(
          {
            check: check.id,
            claim: report.claim,
            proof: report.proof,
            request: review.request,
            response: review.response,
            context: review.contextManifest,
            release: report.runtimeRelease,
          },
          review.contextId,
          review.packet.review,
        );
      unmet.push(
        ...reviewPrerequisites(
          admission.module,
          check,
          review.packet,
          checked ?? false,
        ),
      );
    } else {
      malformed(
        "The retained proof contains an unsupported completion result.",
      );
    }
  }
  if (uncovered.length) {
    const [first, ...rest] = uncovered;
    if (first)
      unmet.push({ kind: "incomplete-coverage", checks: [first, ...rest] });
  }

  const owner = FixedEvaluationOwner.load();
  const evaluation = owner && loadAcceptedEvaluation(owner);
  if (!evaluation) {
    unmet.push({
      kind: "evaluation-missing",
      policy: kit.plan.evaluationPolicy,
    });
  } else if (
    !sameBinding(evaluation.manifest.runtimeRelease, proof.runtimeRelease)
  ) {
    unmet.push({
      kind: "evaluation-stale",
      expected: proof.runtimeRelease,
      observed: evaluation.manifest.runtimeRelease,
    });
  } else {
    requireBinding(
      "retained evaluation policy",
      valueBinding(kit.plan.evaluationPolicy),
      valueBinding(evaluation.receipt.policy),
      "stale-input",
    );
    if (
      !evaluation.manifest.evaluatedKits.some((evaluated) =>
        sameBinding(evaluated, proof.kit),
      )
    )
      malformed("The exact retained candidate kit was not evaluated.");
  }

  await retained.requireCurrent();
  const current = loadVerificationAdmission(snapshot);
  requireBinding(
    "current retained verification release",
    proof.runtimeRelease,
    current.release.binding,
    "stale-input",
  );
  requireBinding(
    "current retained verification input",
    proof.inputManifest,
    current.module.inputBinding,
    "stale-input",
  );
  contexts.requireCurrent();
  formal?.requireCurrent();
  owner?.requireCurrent();

  const [first, ...rest] = unmet;
  if (first) return { kind: "unmet", prerequisites: [first, ...rest] };
  if (!evaluation) malformed("The exact candidate evaluation is missing.");
  return {
    kind: "candidate-ready",
    scope: "isolated-candidate",
    kit: report.kit,
    proof: report.proof,
    acceptedEvaluation: evaluation.binding,
    judgmentStatus: "attributed-with-separate-context-evidence",
  };
}
