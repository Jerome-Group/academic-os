import { Ajv } from "ajv";
import { writtenControlPaths } from "../conformance/control-paths.js";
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
import {
  projectArchivedCuration,
  projectArchivedProfile,
} from "./archived-controller-projections.js";
import {
  canonicalDefinitionPreviewPaths,
  projectCanonicalDefinition,
} from "./canonical-definition-preview.js";
import {
  historicalArchivePacketFields,
  type HistoricalArchivePacket,
  historicalProjectionRefusal,
  readDetachedHistoricalArchive,
} from "./detached-historical-archive.js";

const controllerPaths = {
  definition: writtenControlPaths.definition,
  profile: writtenControlPaths.profile,
  curation: writtenControlPaths.curationRegister,
} as const;
type Controller = keyof typeof controllerPaths;
type Packet = HistoricalArchivePacket & {
  controllers: Record<Controller, string>;
};
const bytes = { type: "string" };
const validatePacket = new Ajv({ strict: true }).compile<Packet>({
  type: "object",
  additionalProperties: false,
  required: [...Object.keys(historicalArchivePacketFields), "controllers"],
  properties: {
    ...historicalArchivePacketFields,
    controllers: {
      type: "object",
      additionalProperties: false,
      required: ["definition", "profile", "curation"],
      properties: { definition: bytes, profile: bytes, curation: bytes },
    },
  },
});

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
  if (!Object.values(packet.controllers).every(canonicalBase64))
    return refuse("invalid-input");
  const archive = readDetachedHistoricalArchive(
    packet,
    input.expectedAcceptanceSha256,
  );
  if (archive.outcome === "refused") return archive;

  const definitionBytes = Buffer.from(packet.controllers.definition, "base64");
  const profileBytes = Buffer.from(packet.controllers.profile, "base64");
  const curationBytes = Buffer.from(packet.controllers.curation, "base64");
  if (
    !archive.verifyController(controllerPaths.definition, definitionBytes) ||
    !archive.verifyController(controllerPaths.profile, profileBytes) ||
    !archive.verifyController(controllerPaths.curation, curationBytes)
  )
    return refuse("controller-custody-mismatch");

  if (
    archive.containsEquivalentPath(controllerPaths.definition, {
      ignoreExact: true,
    })
  )
    return refuse("competing-definition-authority");
  const observed: ControlObservation[] = [];
  for (const path of canonicalDefinitionPreviewPaths) {
    if (path === controllerPaths.definition) continue;
    if (archive.containsEquivalentPath(path))
      observed.push({
        kind: "unreadable",
        failure: "unsafe",
        path,
        reason: "Archive contains a competing control.",
      });
  }
  const definition = projectCanonicalDefinition({
    module: archive.identity.moduleCode,
    files: [
      ...observed,
      {
        kind: "file",
        path: controllerPaths.definition,
        bytes: definitionBytes,
      },
    ],
    expectedSourceSha256: sha256(definitionBytes),
    identityBytes: archive.identityBytes,
  });
  if (definition.outcome !== "projected") return definition;
  if (digest(definition.identity) !== digest(archive.identity))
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
    archive: archive.archive,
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
