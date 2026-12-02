import { Ajv } from "ajv";
import { learningWorkspaceRoot } from "../contract/learning-workspace.js";
import { pinnedDocumentPaths } from "../contract/pinned-documents.js";
import type { PublicationBundle } from "../controls-publication/index.js";
import {
  canonicalBase64,
  digest,
  freezeBytes,
  sha256,
} from "../controls/canonical-json.js";
import type {
  Evidence,
  EvidenceControl,
  PreferencesControl,
} from "../controls/generated/module-data-1.js";
import {
  moduleDataSchemaId,
  validateIdentity,
  validateModuleData,
} from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import {
  type HistoricalArchivePacket,
  historicalArchivePacketFields,
  historicalProjectionRefusal,
  readDetachedHistoricalArchive,
} from "./detached-historical-archive.js";

const path = pinnedDocumentPaths.teachingPreferences;
const localPath = `${learningWorkspaceRoot}/preferences.local.md`;
const bundleId = "academic-os:teaching-preferences";

type Packet = HistoricalArchivePacket & { pinBase64: string };
const validatePacket = new Ajv({ strict: true }).compile<Packet>({
  type: "object",
  additionalProperties: false,
  required: [...Object.keys(historicalArchivePacketFields), "pinBase64"],
  properties: {
    ...historicalArchivePacketFields,
    pinBase64: { type: "string" },
  },
});

export function projectHistoricalPreferences(input: {
  packetBytes: Uint8Array;
  releaseSha256: string;
  expectedAcceptanceSha256: string;
  governingPinSha256: string;
}) {
  const refuse = historicalProjectionRefusal;
  const read = readStrictJson(
    input.packetBytes,
    "historical Preferences packet",
  );
  if (
    read.kind !== "read" ||
    !validatePacket(read.value) ||
    !canonicalBase64(read.value.pinBase64)
  )
    return refuse("invalid-input");
  const packet = read.value;
  const archive = readDetachedHistoricalArchive(
    packet,
    input.expectedAcceptanceSha256,
  );
  if (archive.outcome === "refused") return archive;
  const identity = readStrictJson(archive.identityBytes, "Module identity");
  if (identity.kind !== "read" || !validateIdentity(identity.value))
    return refuse("invalid-module-identity");
  if (digest(identity.value) !== digest(archive.identity))
    return refuse("archive-identity-mismatch");

  const pin = Buffer.from(packet.pinBase64, "base64");
  if (
    !archive.verifyController(path, pin) ||
    archive.containsEquivalentPath(path, { ignoreExact: true })
  )
    return refuse("preferences-custody-mismatch");
  const bytes = freezeBytes(pin);
  if (bytes.byteSha256 !== input.governingPinSha256)
    return refuse("governing-preferences-mismatch");
  if (archive.containsEquivalentPath(localPath))
    return refuse("local-preferences-present");
  const id = `evidence:pinned-teaching-preferences-${bytes.byteSha256}`;
  const retainedPath = `.academic-os/retained-inputs/${bytes.byteSha256}`;
  const version = `sha256:${bytes.byteSha256}`;
  const references = [
    { kind: "evidence", id },
  ] satisfies PreferencesControl["sharedBundle"]["evidence"];
  const original: Evidence = {
    id,
    locator: {
      kind: "retained-original",
      path: retainedPath,
      byteLength: bytes.byteLength,
      byteSha256: bytes.byteSha256,
    },
    citation:
      "Byte-exact seeded teaching preferences governed by ADR-0015 and ADR-0027",
    content: { kind: "known", value: bytes.byteSha256, evidence: references },
    checked: {
      kind: "unknown",
      reason: "The archived bytes do not establish an observation date.",
      evidence: [],
    },
  };
  const controlIdentity = {
    $schema: moduleDataSchemaId,
    schemaVersion: 1,
    module: identity.value.module,
    moduleCode: identity.value.moduleCode,
  } as const;
  const preferences: PreferencesControl = {
    ...controlIdentity,
    role: "preferences",
    sharedBundle: {
      id: bundleId,
      version,
      byteSha256: bytes.byteSha256,
      evidence: references,
    },
    refinements: [],
  };
  const evidence: EvidenceControl = {
    ...controlIdentity,
    role: "evidence",
    entries: [original],
  };
  if (![preferences, evidence].every((value) => validateModuleData(value)))
    return refuse("invalid-projected-preferences");
  const dependencies: PublicationBundle["dependencies"] = [
    { kind: "retained-original", evidenceId: id, path: retainedPath, bytes },
    {
      kind: "shared-preferences",
      id: bundleId,
      version,
      path: retainedPath,
      bytes,
    },
  ];
  const proposal = {
    schemaVersion: 1,
    outcome: "projected",
    authority: "unadmitted",
    effects: [],
    scope: "historical-shared-preferences-only",
    projectionReleaseSha256: input.releaseSha256,
    packetSha256: sha256(input.packetBytes),
    archive: archive.archive,
    identity: identity.value,
    identitySha256: sha256(archive.identityBytes),
    governingPin: { path, byteSha256: bytes.byteSha256 },
    localPreferences: { path: localPath, kind: "absent-in-accepted-archive" },
    controls: [preferences, evidence],
    dependencies,
  } as const;
  return { ...proposal, proposalSha256: digest(proposal) };
}
