import { readHistoricalArtifactPlanAcceptance } from "../controls-publication/index.js";
import { digest, sha256 } from "../controls/canonical-json.js";
import type { compileNativeArtifactPlan } from "./native-artifact-plan/compile.js";

type Plan = Extract<
  ReturnType<typeof compileNativeArtifactPlan>,
  { outcome: "compiled" }
>["plan"];

export function readDetachedArchiveAcceptance(input: {
  bytes: Uint8Array;
  expectedSha256: string;
  plan: Plan;
  planSha256: string;
  planInput: Uint8Array;
}) {
  let row: ReturnType<typeof readHistoricalArtifactPlanAcceptance>;
  try {
    row = readHistoricalArtifactPlanAcceptance(input.bytes);
  } catch {
    return undefined;
  }
  const { approvalBinding: binding } = row;
  const { plan, planInput } = input;
  const { source, destination, packet, module } = binding;
  if (
    digest(row) !== input.expectedSha256 ||
    row.approvalBindingSha256 !== digest(binding) ||
    binding.planSha256 !== input.planSha256 ||
    packet.byteLength !== planInput.byteLength ||
    packet.byteSha256 !== sha256(planInput) ||
    module.id !== plan.naming.module.module ||
    module.code !== plan.naming.module.moduleCode ||
    source.observationSha256 !== plan.source.observationSha256 ||
    source.admissionSha256 !== plan.source.admissionSha256 ||
    source.receiptSha256 !== plan.source.receiptSha256 ||
    destination.projectionSha256 !== plan.destination.observationSha256 ||
    destination.expectedHeadSha256 !== plan.destination.expectedHeadSha256
  )
    return undefined;
  return {
    candidateId: source.candidateId,
    copiedManifestSha256: source.copiedManifestSha256,
  };
}
