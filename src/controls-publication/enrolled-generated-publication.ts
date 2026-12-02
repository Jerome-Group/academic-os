import { isRecord } from "../conformance/value-shape.js";
import { digest, sha256 } from "./codec.js";
import { createPublicationService } from "./index.js";
import { requireInputBytes } from "./limits.js";
import type { withPublicationOwner } from "./owner.js";
import { parseBytes, validateBundle, validatePublishInput } from "./schema.js";

const sha = /^[a-f0-9]{64}$/u;

export function runEnrolledGeneratedPublication(input: {
  readonly action: "publish" | "inspect";
  readonly enrollment: unknown;
  readonly bundleBytes: Uint8Array;
  readonly owner: typeof withPublicationOwner;
}) {
  const { action, enrollment, owner } = input;
  requireInputBytes(input.bundleBytes);
  const bundleBytes = new Uint8Array(input.bundleBytes);
  if (
    !isRecord(enrollment) ||
    enrollment.role !== "publication" ||
    !isRecord(enrollment.publication)
  )
    throw new Error("invalid-enrollment");
  const recipe = enrollment.publication;
  if (
    typeof recipe.requestId !== "string" ||
    typeof recipe.candidateId !== "string" ||
    typeof recipe.bundleSha256 !== "string" ||
    !sha.test(recipe.bundleSha256) ||
    recipe.bundleByteLength !== bundleBytes.byteLength ||
    recipe.bundleSha256 !== sha256(bundleBytes) ||
    !Array.isArray(recipe.namedArtifactPlacements)
  )
    throw new Error("invalid-enrollment");
  const request = {
    requestId: recipe.requestId,
    candidateId: recipe.candidateId,
    expectedHead: { kind: "absent" } as const,
  };
  if (
    !validatePublishInput({
      ...request,
      inputBytesBase64: Buffer.from(bundleBytes).toString("base64"),
    })
  )
    throw new Error("invalid-enrollment");
  const bundle = parseBytes(bundleBytes, validateBundle);
  if (
    bundle.schemaVersion !== 4 ||
    digest(bundle.namedArtifactPlacements) !==
      digest(recipe.namedArtifactPlacements)
  )
    throw new Error("invalid-enrollment");
  const service = createPublicationService({ exclusionPaths: [] }, owner);
  if (action === "inspect")
    return service.inspect({
      candidateId: request.candidateId,
      selection: { kind: "current" },
    });
  if (action !== "publish") throw new Error("invalid-enrollment");
  return service.publish({ ...request, bundleBytes });
}
