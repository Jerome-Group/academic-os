import { Ajv } from "ajv";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readHistoricalSourceReceipt } from "../controls-publication/index.js";
import { canonicalBase64, digest, sha256 } from "../controls/canonical-json.js";
import type {
  Evidence,
  EvidenceControl,
} from "../controls/generated/module-data-1.js";
import {
  moduleDataSchemaId,
  validateModuleData,
} from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import type { ControlObservation } from "../controls/types.js";
import { collisionKey } from "../naming/unicode.js";
import {
  projectArchivedCuration,
  projectArchivedProfile,
} from "./archived-controller-projections.js";
import {
  canonicalDefinitionPreviewPaths,
  projectCanonicalDefinition,
} from "./canonical-definition-preview.js";
import { readDetachedArchiveAcceptance } from "./detached-archive-acceptance.js";
import { compileNativeArtifactPlan } from "./native-artifact-plan/compile.js";

const controllerPaths = {
  definition: writtenControlPaths.definition,
  profile: writtenControlPaths.profile,
  curation: writtenControlPaths.curationRegister,
} as const;
type Controller = keyof typeof controllerPaths;
type Packet = {
  schemaVersion: 1;
  planInputBase64: string;
  sourceSha256: string;
  destinationSha256: string;
  planSha256: string;
  acceptanceRecordBase64: string;
  receiptBase64: string;
  identityBase64: string;
  controllers: Record<Controller, string>;
};
const sha = { type: "string", pattern: "^[a-f0-9]{64}$" };
const bytes = { type: "string" };
const validatePacket = new Ajv({ strict: true }).compile<Packet>({
  type: "object",
  additionalProperties: false,
  required: [
    "schemaVersion",
    "planInputBase64",
    "sourceSha256",
    "destinationSha256",
    "planSha256",
    "acceptanceRecordBase64",
    "receiptBase64",
    "identityBase64",
    "controllers",
  ],
  properties: {
    schemaVersion: { const: 1 },
    planInputBase64: bytes,
    sourceSha256: sha,
    destinationSha256: sha,
    planSha256: sha,
    acceptanceRecordBase64: bytes,
    receiptBase64: bytes,
    identityBase64: bytes,
    controllers: {
      type: "object",
      additionalProperties: false,
      required: ["definition", "profile", "curation"],
      properties: { definition: bytes, profile: bytes, curation: bytes },
    },
  },
});

export function historicalProjectionRefusal(code: string) {
  return {
    schemaVersion: 1,
    outcome: "refused",
    authority: "unadmitted",
    effects: [],
    code,
  } as const;
}

export function projectHistoricalControllers(input: {
  packetBytes: Uint8Array;
  releaseSha256: string;
  expectedAcceptanceSha256: string;
}) {
  const refuse = historicalProjectionRefusal;
  const read = readStrictJson(
    input.packetBytes,
    "historical controller packet",
  );
  if (read.kind !== "read" || !validatePacket(read.value))
    return refuse("invalid-input");
  const packet = read.value;
  if (
    ![
      packet.planInputBase64,
      packet.acceptanceRecordBase64,
      packet.receiptBase64,
      packet.identityBase64,
      ...Object.values(packet.controllers),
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
    expectedSha256: input.expectedAcceptanceSha256,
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

  function archivedController(role: Controller) {
    const path = controllerPaths[role];
    const pathHex = Buffer.from(path).toString("hex");
    const claim = plan.operations.find((op) => op.source.pathHex === pathHex);
    if (claim?.kind !== "archive-control") return undefined;
    const value = Buffer.from(packet.controllers[role], "base64");
    return value.byteLength === claim.source.byteLength &&
      sha256(value) === claim.source.byteSha256
      ? value
      : undefined;
  }
  const definitionBytes = archivedController("definition");
  const profileBytes = archivedController("profile");
  const curationBytes = archivedController("curation");
  if (!definitionBytes || !profileBytes || !curationBytes)
    return refuse("controller-custody-mismatch");

  const definitionPathHex = Buffer.from(controllerPaths.definition).toString(
    "hex",
  );
  const competingPaths = new Set(
    [...plan.operations.map(({ source }) => source), ...plan.sourceDirectories]
      .filter(({ pathHex }) => pathHex !== definitionPathHex)
      .map(({ pathHex }) =>
        collisionKey(Buffer.from(pathHex, "hex").toString("utf8")),
      ),
  );
  if (competingPaths.has(collisionKey(controllerPaths.definition)))
    return refuse("competing-definition-authority");
  const observed: ControlObservation[] = [];
  for (const path of canonicalDefinitionPreviewPaths) {
    if (path === controllerPaths.definition) continue;
    if (competingPaths.has(collisionKey(path)))
      observed.push({
        kind: "unreadable",
        failure: "unsafe",
        path,
        reason: "Archive contains a competing control.",
      });
  }
  const definition = projectCanonicalDefinition({
    module: plan.naming.module.moduleCode,
    files: [
      ...observed,
      {
        kind: "file",
        path: controllerPaths.definition,
        bytes: definitionBytes,
      },
    ],
    expectedSourceSha256: sha256(definitionBytes),
    identityBytes: Buffer.from(packet.identityBase64, "base64"),
  });
  if (definition.outcome !== "projected") return definition;
  if (digest(definition.identity) !== digest(plan.naming.module))
    return refuse("archive-identity-mismatch");

  const profileEvidence = archiveEvidence("profile", profileBytes);
  const curationEvidence = archiveEvidence("curation", curationBytes);
  const evidence: EvidenceControl = {
    $schema: moduleDataSchemaId,
    schemaVersion: 1,
    module: definition.identity.module,
    moduleCode: definition.identity.moduleCode,
    role: "evidence",
    entries: [
      definition.proposedRetainedOriginal,
      profileEvidence,
      curationEvidence,
    ],
  };
  let profile: ReturnType<typeof projectArchivedProfile>;
  let curation: ReturnType<typeof projectArchivedCuration>;
  try {
    profile = projectArchivedProfile(
      profileBytes,
      definition.identity,
      profileEvidence,
    );
    curation = projectArchivedCuration(
      curationBytes,
      definition.identity,
      curationEvidence,
    );
  } catch {
    return refuse("invalid-archived-controller");
  }
  if (!profile || !curation) return refuse("invalid-archived-controller");
  if (profile.kind === "oversized")
    return refuse("projection-output-too-large");
  if (
    ![profile.profile, curation.curation, evidence].every((value) =>
      validateModuleData(value),
    )
  )
    return refuse("invalid-projected-controller");

  const proposal = {
    schemaVersion: 1,
    outcome: "projected",
    authority: "unadmitted",
    effects: [],
    scope: "historical-controllers-only",
    projectionReleaseSha256: input.releaseSha256,
    packetSha256: sha256(input.packetBytes),
    archive: {
      custody: "supplied-detached-archive-observation",
      acceptanceSha256: input.expectedAcceptanceSha256,
      planSha256: compiled.planSha256,
      source: plan.source,
      copiedManifestSha256: archivedManifest.sha256,
      acquisitionReleaseSha256: receipt.releaseDigest,
      originalProvenance: receipt.originalProvenance,
    },
    identity: definition.identity,
    identitySha256: definition.identitySha256,
    controls: [
      definition.definition,
      profile.profile,
      curation.curation,
      evidence,
    ],
    unresolved: {
      definitionCitations: definition.unresolvedCitations,
      definitionCitationLinks: definition.unresolvedCitationLinks,
      profile: profile.unresolved,
      curationEvents: curation.unresolvedEvents,
      sharedPreferences: "independent-binding-required",
    },
  } as const;
  return { ...proposal, proposalSha256: digest(proposal) };
}

function archiveEvidence(
  role: "profile" | "curation",
  bytes: Uint8Array,
): Evidence {
  const hash = sha256(bytes);
  const id = `evidence:legacy-${role}-${hash}`;
  return {
    id,
    locator: {
      kind: "retained-original",
      path: `.academic-os/retained-inputs/${hash}`,
      byteLength: bytes.byteLength,
      byteSha256: hash,
    },
    citation:
      role === "profile"
        ? "Exact legacy Module Profile bytes"
        : "Exact legacy Curation Register bytes",
    content: {
      kind: "known",
      value: hash,
      evidence: [{ kind: "evidence", id }],
    },
    checked: {
      kind: "unknown",
      reason: "The archive bytes do not establish an observation date.",
      evidence: [],
    },
  };
}
