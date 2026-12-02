import type {
  Check,
  CheckResult,
  LogicalFile,
  RunProof,
  RunResult,
} from "../controls/generated/module-verification-1.js";
import type { VerificationModule } from "./module.js";
import { executeLatexCheck } from "./execute-latex-check.js";
import { observeStructuralCheck } from "./observe-structural-check.js";
import { observeWorkflowCheck } from "./observe-workflow-check.js";
import {
  jsonFile,
  malformed,
  parseVerification,
  maximumVerificationBytes,
  valueBinding,
  verificationProblem,
} from "./packets.js";
import {
  admitVerificationRun,
  type AcquireVerificationAdmission,
} from "./run-admission.js";
import { RunClaimUnconfirmed, VerificationRunOwner } from "./run-evidence.js";

type Admission = Awaited<ReturnType<typeof admitVerificationRun>>;

export async function executeVerificationRun(
  input: unknown,
  acquire?: AcquireVerificationAdmission,
): Promise<RunResult> {
  let claimed: Awaited<ReturnType<VerificationRunOwner["begin"]>> | undefined;
  try {
    const admission = await admitVerificationRun(input, acquire);
    const { kit, module, release } = admission;
    const owner =
      admission.kind === "acquired"
        ? await VerificationRunOwner.loadFixed("held-acquisition", [
            admission.publicationRoot,
          ])
        : await VerificationRunOwner.loadFixed();
    const workspace = await owner.begin({
      kit: kit.digest,
      input: module.inputBinding,
      release: release.binding,
    });
    claimed = workspace;
    const files: LogicalFile[] = [];
    const retain = async (file: LogicalFile) => {
      const retained = await workspace.retain(file);
      files.push(file);
      return retained;
    };
    await retain(jsonFile("input.json", module.packet));
    let spawnedChildren = 0;
    let scratchAllocated = false;
    const results: CheckResult[] = [];
    const requests: LogicalFile[] = [];
    for (const check of kit.plan.checks) {
      const preflight = kit.plan.prerequisites.find(
        ({ check: id }) => id === check.id,
      );
      if (preflight) {
        results.push({ kind: "unmet", prerequisite: preflight });
        continue;
      }
      switch (check.kind) {
        case "controls":
        case "naming":
        case "artifact": {
          const observation = observeStructuralCheck(module, check);
          await retain(observation.evidence);
          results.push(observation.result);
          break;
        }
        case "workflow": {
          const observed = observeWorkflowCheck({
            module,
            check,
            release: release.binding,
          });
          await retain(observed.evidence);
          results.push(observed.result);
          break;
        }
        case "build": {
          const recipe = release.packet.toolRecipes.find(
            (candidate) => candidate.kind === check.recipe,
          );
          if (!recipe || admission.kind === "acquired") {
            results.push({
              kind: "unmet",
              prerequisite: {
                kind: "unavailable-tool",
                check: check.id,
                recipe: check.recipe,
              },
            });
            break;
          }
          scratchAllocated = true;
          const checked = await workspace.withScratch((scratch) =>
            executeLatexCheck({ module, check, recipe, scratch }),
          );
          spawnedChildren += checked.commands;
          for (const file of checked.evidence) await retain(file);
          results.push(checked.result);
          break;
        }
        case "assessment":
        case "mathematics": {
          const request = reviewRequest(module, check);
          requests.push(request);
          const binding = await retain(request);
          results.push({
            kind: "unmet",
            prerequisite: {
              kind: "missing-review",
              check: check.id,
              request: binding,
            },
          });
          break;
        }
        default: {
          const unsupported: never = check;
          return unsupported;
        }
      }
    }
    const first = results[0];
    if (!first) malformed("The verification plan has no checks.");
    await retain(jsonFile("results.json", results));
    const teardown = await retain(
      jsonFile("teardown.json", {
        protocol: "module-verification-run-teardown/1",
        claim: workspace.claim,
        scratchAllocated,
        spawnedChildren,
      }),
    );
    const evidenceReadback = await retain(
      jsonFile("readback.json", await workspace.readBack()),
    );
    const firstFile = files[0];
    if (!firstFile) malformed("The verification run retained no evidence.");
    const proof: RunProof = {
      protocol: "module-verification-run/1",
      inputManifest: module.inputBinding,
      kit: kit.digest,
      runtimeRelease: release.binding,
      scope: module.packet.scope.kind,
      reviews: [],
      results: [first, ...results.slice(1)],
      evidenceFiles: [firstFile, ...files.slice(1)],
      cleanup: {
        kind: "retained",
        claim: workspace.claim,
        teardown,
        evidenceReadback,
      },
    };
    const proofBinding = await workspace.retain(jsonFile("proof.json", proof));
    const request = requests[0];
    const run: RunResult = request
      ? {
          kind: "review-required",
          proof,
          requests: [request, ...requests.slice(1)],
        }
      : { kind: "recorded", proof };
    const verified = parseVerification<RunResult>(run, "RunResult", false);
    const encoded = JSON.stringify({
      jsonrpc: "2.0",
      id: "x".repeat(256),
      result: {
        isError: verified.kind === "review-required",
        content: [{ type: "text", text: JSON.stringify(verified) }],
        structuredContent: verified,
      },
    });
    if (Buffer.byteLength(encoded) >= maximumVerificationBytes) {
      const complete = valueBinding(verified);
      const receipt = await workspace.retain(
        jsonFile("result-receipt.json", {
          protocol: "module-verification-retained-result/1",
          kind: verified.kind,
          complete,
          proof: proofBinding,
          requests: requests.map(({ path, content }) => ({
            path,
            binding: {
              byteLength: content.byteLength,
              byteSha256: content.byteSha256,
            },
          })),
        }),
      );
      await workspace.readBack();
      return {
        kind: "retained-locally",
        runHandle: workspace.claim.byteSha256,
        proof: proofBinding,
        receipt,
        completeBytes: complete.byteLength,
      };
    }
    await workspace.readBack();
    return verified;
  } catch (error) {
    if (error instanceof RunClaimUnconfirmed)
      return {
        kind: "run-interrupted",
        runHandle: error.claim.byteSha256,
        failure: verificationProblem(error).refusal,
        receipt: null,
      };
    const { refusal } = verificationProblem(error);
    if (!claimed) return { kind: "refused", refusal };
    return {
      kind: "run-interrupted",
      runHandle: claimed.claim.byteSha256,
      failure: refusal,
      receipt: await claimed.recordInterruption(refusal.kind),
    };
  }
}

function reviewRequest(
  module: Admission["module"],
  check: Extract<Check, { kind: "assessment" | "mathematics" }>,
) {
  const ids =
    check.kind === "assessment"
      ? [
          check.submission.id,
          check.question.id,
          ...check.applicabilityDecisions.map(({ id }) => id),
        ]
      : [check.attempt.id, check.claim.source.id];
  const decisions = module.packet.acceptedDecisions.filter(({ reference }) =>
    ids.includes(reference.id),
  );
  const references = new Set([
    ...ids,
    ...decisions.flatMap(({ subject }) =>
      subject.kind === "rubric-applicability"
        ? [subject.fragment.source.id]
        : [],
    ),
  ]);
  return jsonFile(
    "requests/" + Buffer.from(check.id).toString("base64url") + ".json",
    {
      protocol: "module-verification-review-request/1",
      check,
      module: module.selected.shape.head.module,
      inputManifest: module.inputBinding,
      observations: module.packet.observations.filter(({ reference }) =>
        references.has(reference.id),
      ),
      decisions,
    },
  );
}
