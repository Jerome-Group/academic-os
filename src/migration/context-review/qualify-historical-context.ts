import { Ajv } from "ajv";
import { writtenControlPaths } from "../../conformance/control-paths.js";
import { supportedContractVersion } from "../../conformance/validate-definition.js";
import { isRecord } from "../../conformance/value-shape.js";
import { historicalContextPath as contextPath } from "../../contract/instruction-paths.js";
import { recordSelectorPath } from "../../controls/authority-paths.js";
import {
  canonicalBase64,
  digest,
  sha256,
} from "../../controls/canonical-json.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  selectedRecordReferences,
} from "../../controls/record-selection.js";
import {
  moduleDataSchemaId,
  validateIdentity,
  validateModuleData,
} from "../../controls/schema-registry.js";
import { readStrictJson } from "../../controls/strict-json.js";
import { canonicalDefinitionPreviewPaths } from "../canonical-definition-preview.js";
import {
  type HistoricalArchivePacket,
  historicalArchivePacketFields,
  historicalProjectionRefusal,
  readDetachedHistoricalArchive,
} from "../detached-historical-archive.js";
import { projectModuleRecord } from "../module-records.js";
import { parseContextReviewCandidate } from "./candidate.js";
import { compileContextRecordProposal } from "./propose-context-records.js";

const historicalInputs = {
  contextBase64: { type: "string" },
  definitionBase64: { type: "string" },
  detachedSelectorBase64: { type: "string" },
  detachedDefinitionBase64: { type: "string" },
  reviewCandidateBase64: { type: "string" },
} as const;
type Packet = HistoricalArchivePacket &
  Record<keyof typeof historicalInputs, string>;
const validatePacket = new Ajv({ strict: true }).compile<Packet>({
  type: "object",
  additionalProperties: false,
  required: [
    ...Object.keys(historicalArchivePacketFields),
    ...Object.keys(historicalInputs),
  ],
  properties: { ...historicalArchivePacketFields, ...historicalInputs },
});

export function qualifyHistoricalContext(input: {
  packetBytes: Uint8Array;
  releaseSha256: string;
  expectedAcceptanceSha256: string;
  expectedProposalSha256: string;
}) {
  const refuse = historicalProjectionRefusal;
  const read = readStrictJson(input.packetBytes, "historical Context packet");
  if (read.kind !== "read" || !validatePacket(read.value))
    return refuse("invalid-input");
  const packet = read.value;
  const {
    contextBase64,
    definitionBase64,
    detachedSelectorBase64,
    detachedDefinitionBase64,
    reviewCandidateBase64,
  } = packet;
  if (
    ![
      contextBase64,
      definitionBase64,
      detachedSelectorBase64,
      detachedDefinitionBase64,
      reviewCandidateBase64,
    ].every(canonicalBase64)
  )
    return refuse("invalid-input");

  const archive = readDetachedHistoricalArchive(
    packet,
    input.expectedAcceptanceSha256,
  );
  if (archive.outcome === "refused") return archive;
  const observedIdentity = readStrictJson(
    archive.identityBytes,
    "archived Module identity",
  );
  if (
    observedIdentity.kind !== "read" ||
    !validateIdentity(observedIdentity.value) ||
    digest(observedIdentity.value) !== digest(archive.identity)
  )
    return refuse("archive-identity-mismatch");
  const definitionPath = writtenControlPaths.definition;
  const contextBytes = Buffer.from(contextBase64, "base64");
  const definitionBytes = Buffer.from(definitionBase64, "base64");
  if (
    !archive.verifyController(contextPath, contextBytes) ||
    !archive.verifyController(definitionPath, definitionBytes)
  )
    return refuse("context-archive-custody-mismatch");
  if (
    archive.containsEquivalentPath(contextPath, { ignoreExact: true }) ||
    canonicalDefinitionPreviewPaths.some((path) =>
      archive.containsEquivalentPath(
        path,
        path === definitionPath ? { ignoreExact: true } : undefined,
      ),
    )
  )
    return refuse("competing-context-archive-authority");

  const identity = archive.identity;
  const detached = readDetachedDefinition(
    identity.moduleCode,
    Buffer.from(detachedSelectorBase64, "base64"),
    Buffer.from(detachedDefinitionBase64, "base64"),
  );
  if (!detached) return refuse("invalid-detached-context-selection");
  const projectedDefinition = projectModuleRecord(
    "definition",
    identity.moduleCode,
    definitionBytes,
  );
  if (projectedDefinition.outcome !== "projected")
    return refuse("invalid-archived-context-definition");
  const parsedDefinition = readStrictJson(
    projectedDefinition.bytes,
    definitionPath,
  );
  if (
    parsedDefinition.kind !== "read" ||
    !isRecord(parsedDefinition.value) ||
    !isRecord(parsedDefinition.value.record)
  )
    return refuse("invalid-archived-context-definition");
  const archivedRecord = parsedDefinition.value.record;
  if (
    digest({
      ...archivedRecord,
      contract_version: supportedContractVersion,
    }) !== digest(detached.definition)
  )
    return refuse("detached-context-definition-mismatch");

  const reviewBytes = Buffer.from(reviewCandidateBase64, "base64");
  const review = parseContextReviewCandidate(reviewBytes);
  if (review.kind !== "read") return refuse("invalid-detached-context-review");
  const proposal = compileContextRecordProposal({
    target: review.candidate.target,
    files: [
      ...detached.files,
      { kind: "file", path: contextPath, bytes: contextBytes },
    ],
    candidateBytes: reviewBytes,
  });
  if (proposal.outcome !== "proposed") return refuse(proposal.code);
  if (proposal.proposalSha256 !== input.expectedProposalSha256)
    return refuse("detached-context-proposal-mismatch");

  const base = {
    $schema: moduleDataSchemaId,
    schemaVersion: 1,
    module: identity.module,
    moduleCode: identity.moduleCode,
  } as const;
  const terms = {
    ...base,
    role: "terms",
    entries: proposal.records.terms.record.terms,
  } as const;
  const decisions = {
    ...base,
    role: "decisions",
    entries: proposal.records.decisions.record.decisions,
  } as const;
  if (
    !validateModuleData(terms) ||
    !validateModuleData(decisions) ||
    decisions.entries.some(({ scope }) =>
      scope.subjects.some(
        (subject) =>
          subject.startsWith("module:") && subject !== identity.module,
      ),
    )
  )
    return refuse("invalid-qualified-context-controls");

  const qualified = {
    schemaVersion: 1,
    outcome: "projected",
    authority: "unadmitted",
    effects: [],
    scope: "archived-context-and-detached-review-only",
    projectionReleaseSha256: input.releaseSha256,
    packetSha256: sha256(input.packetBytes),
    archive: archive.archive,
    identity,
    identitySha256: sha256(archive.identityBytes),
    source: {
      context: proposal.source,
      definition: {
        path: definitionPath,
        byteLength: definitionBytes.byteLength,
        sha256: sha256(definitionBytes),
        contractVersion: archivedRecord.contract_version,
      },
    },
    detachedReview: {
      custody: "supplied-detached-record-snapshot",
      contractVersion: supportedContractVersion,
      selectorSha256: proposal.base.selectorSha256,
      definitionSha256: proposal.base.selector.records.definition,
      candidateSha256: proposal.candidateSha256,
      proposalSha256: proposal.proposalSha256,
      evidence: proposal.evidence,
    },
    controls: [terms, decisions],
  } as const;
  return { ...qualified, projectionSha256: digest(qualified) };
}

function readDetachedDefinition(
  module: string,
  selectorBytes: Uint8Array,
  definitionBytes: Uint8Array,
) {
  const selector = {
    kind: "file",
    path: recordSelectorPath,
    bytes: selectorBytes,
  } as const;
  try {
    const selection = readRecordAuthority(module, [selector]);
    if (selection.kind !== "selected") return undefined;
    const [definition, ...additional] = selectedRecordReferences(
      selection.selector,
    );
    if (definition?.kind !== "definition" || additional.length !== 0)
      return undefined;
    const files = [
      selector,
      { kind: "file", path: definition.path, bytes: definitionBytes } as const,
    ];
    const record = readSelectedModuleRecords(selection, files).records.get(
      "definition",
    );
    if (!record || record.contract_version !== supportedContractVersion)
      return undefined;
    return { files, definition: record };
  } catch {
    return undefined;
  }
}
