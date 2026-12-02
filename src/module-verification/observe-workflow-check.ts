import { activityProblem } from "../controls/activity-failure.js";
import { resolveActivityPreparation } from "../controls/activity-preparation.js";
import {
  freezeBytes,
  encodeCanonicalJson,
} from "../controls/canonical-json.js";
import type {
  Check,
  CheckResult,
  LogicalFile,
  OwnerEvidence,
} from "../controls/generated/module-verification-1.js";
import type { VerificationModule } from "./module.js";
import { syntheticVerificationActivityRegistry } from "./synthetic-activity-procedures.js";
import {
  bytes,
  jsonFile,
  malformed,
  requireBinding,
  valueBinding,
  type Binding,
} from "./packets.js";

export function observeWorkflowCheck(input: {
  module: VerificationModule;
  check: Extract<Check, { kind: "workflow" }>;
  release: Binding;
}): { result: CheckResult; evidence: LogicalFile } {
  const { module, check } = input;
  const procedure = module.observation(check.procedure.id);
  const file =
    "checks/" + Buffer.from(check.id).toString("base64url") + ".json";
  if (module.packet.admission.kind === "acquisition-handle/1")
    return noNativeWorkflow(
      check,
      file,
      { reason: "acquired-workflow-owner-required" },
      true,
    );
  let preparation: ReturnType<typeof resolveActivityPreparation>;
  try {
    if (procedure?.reference.kind !== "evidence")
      malformed("The workflow procedure observation is missing.");
    preparation = resolveActivityPreparation({
      before: {
        moduleCode: module.selected.shape.head.moduleCode,
        files: activityInputs(module),
      },
      request: {
        candidateId: "candidate:verification-pure",
        selection: { kind: "exact", target: check.target },
        requested: { kind: "official" },
      },
      releaseDigest: input.release.byteSha256,
      registry: syntheticVerificationActivityRegistry,
    });
    requireBinding(
      "verification workflow procedure",
      procedure.file.content,
      preparation.procedure.bytes,
      "stale-input",
    );
  } catch (error) {
    return noNativeWorkflow(check, file, activityProblem(error));
  }
  if (check.scope === "native-execution")
    return noNativeWorkflow(check, file, {
      reason: "native-owner-required",
      preparation,
    });
  const evidence = jsonFile(file, { owner: "activity", preparation });
  return {
    result: {
      kind: "observed",
      check: check.id,
      claim: "pure-workflow-contract",
      evidence: [
        {
          byteLength: evidence.content.byteLength,
          byteSha256: evidence.content.byteSha256,
        },
      ],
    },
    evidence,
  };
}

function noNativeWorkflow(
  check: Extract<Check, { kind: "workflow" }>,
  path: string,
  diagnostics: unknown,
  requiresOwner = check.scope === "native-execution",
) {
  const owner: OwnerEvidence = {
    kind: "owner-evidence",
    owner: "activity",
    subject: valueBinding(check),
    diagnostics: freezeBytes(encodeCanonicalJson(diagnostics)),
  };
  const evidence = jsonFile(path, owner);
  const result: CheckResult = requiresOwner
    ? {
        kind: "unmet",
        prerequisite: {
          kind: "native-workflow-unmet",
          check: check.id,
          owner,
        },
      }
    : {
        kind: "failed",
        reason: "owner-finding",
        check: check.id,
        evidence: [
          {
            byteLength: evidence.content.byteLength,
            byteSha256: evidence.content.byteSha256,
          },
        ],
      };
  return { result, evidence };
}

function activityInputs(module: VerificationModule) {
  const evidence = module.control("evidence");
  const preferences = module.control("preferences");
  const allowed = new Set(
    evidence.role === "evidence"
      ? evidence.entries.flatMap((entry) =>
          entry.locator.kind === "retained-original"
            ? [entry.locator.path]
            : [],
        )
      : [],
  );
  if (preferences.role === "preferences")
    allowed.add(
      ".academic-os/retained-inputs/" + preferences.sharedBundle.byteSha256,
    );
  const files = new Map(
    module.packet.selectedFiles.map((file) => [file.path, file]),
  );
  for (const file of [
    ...module.packet.procedurePreferences,
    ...module.packet.observations.map((observation) => observation.file),
  ])
    if (allowed.has(file.path) && !files.has(file.path))
      files.set(file.path, file);
  return [...files.values()].map((file) => ({
    kind: "file" as const,
    path: file.path,
    bytes: bytes(file.content),
  }));
}
