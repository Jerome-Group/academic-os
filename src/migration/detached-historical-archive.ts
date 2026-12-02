import { readHistoricalSourceReceipt } from "../controls-publication/index.js";
import { canonicalBase64, digest, sha256 } from "../controls/canonical-json.js";
import { collisionKey } from "../naming/unicode.js";
import { readDetachedArchiveAcceptance } from "./detached-archive-acceptance.js";
import { compileNativeArtifactPlan } from "./native-artifact-plan/compile.js";

export type HistoricalArchivePacket = {
  schemaVersion: 1;
  planInputBase64: string;
  sourceSha256: string;
  destinationSha256: string;
  planSha256: string;
  acceptanceRecordBase64: string;
  receiptBase64: string;
  identityBase64: string;
};
const sha = { type: "string", pattern: "^[a-f0-9]{64}$" };
const bytes = { type: "string" };
export const historicalArchivePacketFields = {
  schemaVersion: { const: 1 },
  planInputBase64: bytes,
  sourceSha256: sha,
  destinationSha256: sha,
  planSha256: sha,
  acceptanceRecordBase64: bytes,
  receiptBase64: bytes,
  identityBase64: bytes,
};

export function historicalProjectionRefusal(code: string) {
  return {
    schemaVersion: 1,
    outcome: "refused",
    authority: "unadmitted",
    effects: [],
    code,
  } as const;
}

export function readDetachedHistoricalArchive(
  packet: HistoricalArchivePacket,
  expectedAcceptanceSha256: string,
) {
  const refuse = historicalProjectionRefusal;
  if (
    ![
      packet.planInputBase64,
      packet.acceptanceRecordBase64,
      packet.receiptBase64,
      packet.identityBase64,
    ].every(canonicalBase64)
  )
    return refuse("invalid-input");
  const planInput = Buffer.from(packet.planInputBase64, "base64");
  const compiled = compileNativeArtifactPlan(planInput, packet);
  if (
    compiled.outcome !== "compiled" ||
    compiled.plan.schemaVersion !== 2 ||
    !("sourceDirectories" in compiled.plan) ||
    compiled.planSha256 !== packet.planSha256
  )
    return refuse("archive-plan-mismatch");

  const { plan } = compiled;
  const acceptance = readDetachedArchiveAcceptance({
    bytes: Buffer.from(packet.acceptanceRecordBase64, "base64"),
    expectedSha256: expectedAcceptanceSha256,
    plan,
    planSha256: compiled.planSha256,
    planInput,
  });
  if (!acceptance) return refuse("archive-acceptance-mismatch");
  const receiptBytes = Buffer.from(packet.receiptBase64, "base64");
  if (sha256(receiptBytes) !== plan.source.receiptSha256)
    return refuse("archive-receipt-mismatch");
  let receipt: ReturnType<typeof readHistoricalSourceReceipt>;
  try {
    receipt = readHistoricalSourceReceipt(receiptBytes);
  } catch {
    return refuse("invalid-archive-receipt");
  }
  if (receipt.scope.candidateId !== acceptance.candidateId)
    return refuse("archive-candidate-mismatch");
  const archivedManifest = receipt.destination.planned;
  if (
    archivedManifest.purpose !== "destination" ||
    archivedManifest.format !== "native-representation/1" ||
    archivedManifest.sha256 !== acceptance.copiedManifestSha256
  )
    return refuse("archive-manifest-mismatch");
  if (
    plan.source.preservationPolicySha256 !==
    digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy: receipt.policy,
    })
  )
    return refuse("archive-preservation-policy-mismatch");

  return {
    outcome: "bound",
    identity: plan.naming.module,
    identityBytes: Buffer.from(packet.identityBase64, "base64"),
    archive: {
      custody: "supplied-detached-archive-observation",
      acceptanceSha256: expectedAcceptanceSha256,
      planSha256: compiled.planSha256,
      source: plan.source,
      copiedManifestSha256: archivedManifest.sha256,
      acquisitionReleaseSha256: receipt.releaseDigest,
      originalProvenance: receipt.originalProvenance,
    },
    verifyController(path: string, bytes: Uint8Array) {
      const pathHex = Buffer.from(path).toString("hex");
      const claim = plan.operations.find((op) => op.source.pathHex === pathHex);
      return (
        claim?.kind === "archive-control" &&
        bytes.byteLength === claim.source.byteLength &&
        sha256(bytes) === claim.source.byteSha256
      );
    },
    containsEquivalentPath(path: string, options?: { ignoreExact: true }) {
      const key = collisionKey(path);
      const exact = Buffer.from(path).toString("hex");
      const matches = ({ pathHex }: { pathHex: string }) =>
        (!options?.ignoreExact || pathHex !== exact) &&
        collisionKey(Buffer.from(pathHex, "hex").toString("utf8")) === key;
      return (
        plan.sourceDirectories.some(matches) ||
        plan.operations.some(({ source }) => matches(source))
      );
    },
  } as const;
}
