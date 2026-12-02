import { createHash } from "node:crypto";
import type { ValidateFunction } from "ajv";
import { digest, encodePublication, equalBytes, sha256 } from "./codec.js";
import { PublicationFailure, refuse } from "./failure.js";
import type {
  AcquisitionInspectResult,
  Admitted,
  AttemptScope,
  Binding,
  ChunkIndex,
  ChunkPage,
  ManifestEntry,
  NativeIntent,
  OwnedBlob,
  Preservation,
  SealedEvidence,
  StrictClaim,
  Success,
} from "./generated/native-source-contract-1.js";
import type { NativeRetainedEvidence } from "./generated/publication-contract-1.js";
import { maximumFileBytes, requireFileBytes } from "./limits.js";
import type {
  DirectoryHandle,
  NamedPlacementDonor,
  NativeResult,
  RegularHandle,
  SealedMetadataReplay,
} from "./native-contract.js";
import {
  compareRepresentation,
  relationFrames,
} from "./native-preservation.js";
import {
  fact,
  type Manifest,
  NativeSourceFailure,
  nativeWindow,
  PlanningAllocation,
  plannedStream,
  RepresentationReader,
  refuseNative,
  scanWindows,
  sourceValue,
} from "./native-source-framing.js";
import { unsharedAllocation } from "./replay-allocation.js";
import {
  parseBytes,
  validateChunkIndex,
  validateChunkPage,
  validateEndFrame,
  validateNativeReceipt,
} from "./schema.js";
import {
  nativeValue,
  type PublicationStore,
  sameLocation,
  sameObject,
} from "./store.js";

export function readStrictDirectory(
  store: PublicationStore,
  id: string,
  visited = new Set<string>(),
): { handle: DirectoryHandle; claim: StrictClaim | null } {
  fact(
    visited.size <= 256 && !visited.has(id),
    "Strict directory ancestry is cyclic or too deep.",
  );
  visited.add(id);
  if (id === digest(store.namespaceClaim))
    return { handle: store.namespace, claim: null };
  const history = store.mixedRecords();
  const bound = history.findKind(
    "native-strict-claim-bound",
    (row) => row.claim.claimId === id,
    true,
  );
  const promoted = history.findKind(
    "native-promotion-observed",
    (row) => row.envelope.claimId === id,
    true,
  );
  let claim = promoted?.envelope ?? bound?.claim;
  fact(
    claim && claim.object.kind === "directory",
    "Missing physically claimed strict directory.",
  );
  const retained = claim;
  const original = store.recordByDigest(retained.generatedClaimRecordDigest);
  fact(
    original?.kind === "directory-claimed" &&
      digest(original.directory.object) === digest(claim.object),
    "Strict directory lacks its full generated physical claim.",
  );
  const endpointAncestors = new Set(visited);
  let parent = readStrictDirectory(
      store,
      claim.location.parentClaimId,
      visited,
    ),
    name = Buffer.from(claim.location.rawNameBase64, "base64").toString("utf8");
  fact(
    Buffer.from(name).toString("base64") === claim.location.rawNameBase64,
    "Strict control name is not UTF-8.",
  );
  const transition = store
    .mixedRecords()
    .findKind(
      "native-promotion-intent",
      (row) =>
        row.envelopeClaimId === id &&
        digest(row.stage) === digest(retained.location),
    );
  if (
    transition?.kind === "native-promotion-intent" &&
    nativeValue(store.native.observeAt(parent.handle, store.name(name)))
      .kind === "absent"
  ) {
    const destination = readStrictDirectory(
      store,
      transition.final.parentClaimId,
      endpointAncestors,
    );
    const finalName = Buffer.from(
      transition.final.rawNameBase64,
      "base64",
    ).toString("utf8");
    fact(
      Buffer.from(finalName).toString("base64") ===
        transition.final.rawNameBase64,
      "Native promotion destination is not exact UTF-8.",
    );
    const stageLocation = store.location(parent.handle, name);
    const finalLocation = store.location(destination.handle, finalName);
    const prior = store
      .records()
      .find(
        (row) =>
          row.kind === "promotion-intent" &&
          row.requestId === `n${transition.scope.intentDigest}` &&
          row.attemptId === `a${transition.scope.attemptId}` &&
          sameObject(row.source.object, original.directory.object) &&
          sameLocation(row.source.location, stageLocation) &&
          sameLocation(row.destination, finalLocation) &&
          store.recordPosition(row) > store.recordPosition(transition),
      );
    fact(
      prior,
      "Native envelope relocation has no exact prior generated promotion intent.",
    );
    parent = destination;
    name = finalName;
    claim = { ...claim, location: transition.final };
  }
  const physical = {
    ...original.directory,
    location: store.location(parent.handle, name),
  };
  const handle = store.openDirectory(parent.handle, name, physical);
  const { linkCount: currentLinks, ...currentMetadata } =
    store.observation(handle).metadata;
  const { linkCount: originalLinks, ...originalMetadata } =
    original.directory.metadata;
  void currentLinks;
  void originalLinks;
  fact(
    digest(currentMetadata) === digest(originalMetadata),
    "Strict control directory metadata changed.",
  );
  return { handle, claim };
}
type EvidenceParent = { claimId: string; handle: DirectoryHandle };

function openNativeOwned(
  store: PublicationStore,
  blob: OwnedBlob,
  verifiedParent?: EvidenceParent,
): { file: RegularHandle; bytes: Uint8Array } {
  fact(
    blob.claim.object.kind === "regular" &&
      BigInt(blob.byteLength) <= BigInt(nativeWindow),
    "Native evidence exceeds its blob bound.",
  );
  const original = store.recordByDigest(blob.claim.generatedClaimRecordDigest);
  fact(
    original?.kind === "file-claimed" &&
      digest(original.file.object) === digest(blob.claim.object) &&
      original.planned.byteSha256 === blob.sha256 &&
      String(original.planned.byteLength) === blob.byteLength,
    "Native blob has no exact full generated physical claim.",
  );
  const parentClaimId = blob.claim.location.parentClaimId;
  fact(
    !verifiedParent || verifiedParent.claimId === parentClaimId,
    "Native blob belongs to another evidence directory.",
  );
  const parent =
    verifiedParent?.handle ?? readStrictDirectory(store, parentClaimId).handle;
  const name = Buffer.from(
    blob.claim.location.rawNameBase64,
    "base64",
  ).toString("utf8");
  fact(
    Buffer.from(name).toString("base64") === blob.claim.location.rawNameBase64,
    "Native evidence name is not UTF-8.",
  );
  const physical = {
    ...original.file,
    location: store.location(parent, name),
  };
  const file = store.openFile(parent, name, physical, "read");
  fact(
    digest(store.observation(file).metadata) === digest(original.file.metadata),
    "Native evidence metadata changed.",
  );
  const bytes = store.read(file, Number(blob.byteLength));
  fact(sha256(bytes) === blob.sha256, "Native owned evidence bytes changed.");
  return { file, bytes };
}
export function readNativeOwned(
  store: PublicationStore,
  blob: OwnedBlob,
): Uint8Array {
  return store.withReadHandles(() => openNativeOwned(store, blob).bytes);
}
export function singleFramed<T>(
  bytes: Uint8Array,
  tag: number,
  validate: ValidateFunction<T>,
): T {
  const data = Buffer.from(bytes);
  fact(
    data.subarray(0, 8).equals(Buffer.from("AONR0001")) && data.length >= 34,
    "Invalid framed index.",
  );
  const length = data.readUInt32BE(9);
  fact(
    data[8] === tag &&
      data.readBigUInt64BE(13) === 0n &&
      length <= nativeWindow &&
      length <= data.length - 21,
    "Invalid index frame header.",
  );
  const end = 21 + length,
    body = data.subarray(21, end),
    value = parseBytes(body, validate);
  fact(
    equalBytes(body, encodePublication(value)),
    "Index JSON is not canonical.",
  );
  fact(
    data[end] === 10 &&
      data.readBigUInt64BE(end + 5) === 1n &&
      data.length === end + 13 + data.readUInt32BE(end + 1),
    "Index has trailing or torn frames.",
  );
  const seal = parseBytes(data.subarray(end + 13), validateEndFrame);
  fact(
    seal.frameCount === "1" &&
      seal.entryCount === "0" &&
      seal.metadataBytes === "0" &&
      seal.precedingSha256 === sha256(data.subarray(0, end)),
    "Index seal differs.",
  );
  return value;
}
function* sealedParts(
  store: PublicationStore,
  sealed: SealedEvidence,
  check: (
    blob: OwnedBlob,
    ordinal: number,
    offset: number,
    part: EvidencePart,
  ) => void,
): IterableIterator<{ bytes: Uint8Array; blob: OwnedBlob; offset: number }> {
  yield* store.withReadHandleStream(function* () {
    const claimId = sealed.index.claim.location.parentClaimId;
    const parent = {
      claimId,
      handle: readStrictDirectory(store, claimId).handle,
    };
    const readPart = (blob: OwnedBlob) =>
      store.withReadHandles(() => openNativeOwned(store, blob, parent).bytes);
    yield* readSealedParts(sealed, check, readPart);
  });
}
function* readSealedParts(
  sealed: SealedEvidence,
  check: (
    blob: OwnedBlob,
    ordinal: number,
    offset: number,
    part: EvidencePart,
  ) => void,
  readPart: (blob: OwnedBlob) => Uint8Array,
) {
  check(sealed.index, 0, 0, "index");
  const index: ChunkIndex = singleFramed(
    readPart(sealed.index),
    9,
    validateChunkIndex,
  );
  fact(
    index.evidenceId === sealed.planned.evidenceId &&
      index.chunkCount === sealed.planned.chunkCount,
    "Owned index does not bind the planned evidence.",
  );
  let ordinal = 0,
    offset = 0;
  const hash = createHash("sha256");
  for (const [pageOrdinal, pageBlob] of index.pages.entries()) {
    check(pageBlob, pageOrdinal, 0, "page");
    const page: ChunkPage = singleFramed(
      readPart(pageBlob),
      8,
      validateChunkPage,
    );
    fact(
      page.evidenceId === index.evidenceId,
      "Owned page has another evidence identity.",
    );
    for (const row of page.chunks) {
      fact(
        row.ordinal === ordinal++ &&
          BigInt(row.offset) === BigInt(offset) &&
          row.blob.evidenceId === index.evidenceId,
        "Owned chunk order/offset/evidence differs.",
      );
      check(row.blob, row.ordinal, offset, "chunk");
      const bytes = readPart(row.blob);
      fact(
        bytes.byteLength > 0 &&
          bytes.byteLength ===
            Math.min(nativeWindow, Number(sealed.planned.byteLength) - offset),
        "Owned chunk is outside the sealed stream's fixed-width geometry.",
      );
      hash.update(bytes);
      const chunkOffset = offset;
      offset += bytes.byteLength;
      yield { bytes, blob: row.blob, offset: chunkOffset };
    }
  }
  fact(
    ordinal === index.chunkCount &&
      String(offset) === sealed.planned.byteLength &&
      hash.digest("hex") === sealed.planned.sha256,
    "Sealed evidence complete bytes/count/hash differ.",
  );
}
type EvidencePart = "index" | "page" | "chunk";
const maximumEvidencePages = 4;

function partSlot(part: string, ordinal: number, chunkCount: number): number {
  if (part === "index" && ordinal === 0) return 0;
  if (part === "page" && ordinal >= 0 && ordinal < maximumEvidencePages)
    return 1 + ordinal;
  if (part === "chunk" && ordinal >= 0 && ordinal < chunkCount)
    return 1 + maximumEvidencePages + ordinal;
  refuseNative(
    "unsupported-representation",
    "Native evidence part is outside its sealed scope.",
  );
}

function sealedPartCheck(
  store: PublicationStore,
  scope: AttemptScope,
  sealed: SealedEvidence,
  sealPosition: number,
) {
  const sameScope = (candidate: AttemptScope) =>
    candidate.intentDigest === scope.intentDigest &&
    candidate.attemptId === scope.attemptId;
  const history = store.mixedRecords();
  const parentClaimId = sealed.index.claim.location.parentClaimId;
  const prefix = `${sealed.planned.purpose}-`;
  const { chunkCount } = sealed.planned;
  // Store positional references to the existing ledger, with zero as absence.
  const slots = new Uint32Array(1 + maximumEvidencePages + chunkCount);
  for (const row of history.ofKind("native-evidence-durable")) {
    const position = store.recordPosition(row);
    if (position >= sealPosition) break;
    const { location } = row.blob.claim;
    if (!sameScope(row.scope) || location.parentClaimId !== parentClaimId)
      continue;
    const name = Buffer.from(location.rawNameBase64, "base64").toString("utf8");
    if (!name.startsWith(prefix)) continue;
    const [, part, ordinal] =
      /^(index|page|chunk)-(0|[1-9][0-9]*)$/u.exec(name.slice(prefix.length)) ??
      [];
    fact(part && ordinal, "Native evidence part has no canonical slot.");
    const slot = partSlot(part, Number(ordinal), chunkCount);
    fact(
      position >= 0 && position < 0xffffffff && slots[slot] === 0,
      "Native evidence part index exceeds its sealed scope or repeats a slot.",
    );
    slots[slot] = position + 1;
  }
  return (
    blob: OwnedBlob,
    ordinal: number,
    offset: number,
    part: EvidencePart,
  ) => {
    const position = slots[partSlot(part, ordinal, chunkCount)];
    const durable = position ? history.at(position - 1) : undefined;
    fact(
      durable?.kind === "native-evidence-durable" &&
        sameScope(durable.scope) &&
        digest(durable.blob) === digest(blob),
      "Native evidence part lacks same-attempt durability.",
    );
    const partIntent = store.recordByDigest(durable.evidenceIntentDigest);
    fact(
      partIntent?.kind === "native-evidence-intent" &&
        sameScope(partIntent.scope) &&
        partIntent.binding.location.parentClaimId === parentClaimId &&
        partIntent.binding.location.rawNameBase64 ===
          Buffer.from(
            [sealed.planned.purpose, part, ordinal].join("-"),
          ).toString("base64") &&
        digest(partIntent.binding) === digest(durable.binding) &&
        partIntent.ordinal === ordinal &&
        BigInt(partIntent.offset) === BigInt(offset) &&
        partIntent.chunkLength === blob.byteLength &&
        partIntent.chunkSha256 === blob.sha256 &&
        partIntent.planned.evidenceId === blob.evidenceId &&
        durable.readbackSha256 === blob.sha256 &&
        (part === "chunk"
          ? digest(partIntent.planned) === digest(sealed.planned)
          : partIntent.planned.purpose === "chunk-index"),
      "Native evidence part disagrees with its durable slot.",
    );
  };
}
export function* readSealed(
  store: PublicationStore,
  sealed: SealedEvidence,
): Generator<Uint8Array> {
  const row = store
    .mixedRecords()
    .findKind(
      "native-evidence-sealed",
      (candidate) =>
        candidate.sealed.index.claim.claimId === sealed.index.claim.claimId &&
        digest(candidate.sealed) === digest(sealed),
    );
  fact(row, "Sealed native evidence lacks its exact retained attempt.");
  for (const part of sealedParts(
    store,
    sealed,
    sealedPartCheck(store, row.scope, sealed, store.recordPosition(row)),
  ))
    yield part.bytes;
}

export function sourceBeforeReplay(
  store: PublicationStore,
  intent: NativeIntent,
  scope: AttemptScope,
  sealBinding: Binding,
  sealed: SealedEvidence,
  evidenceParent: EvidenceParent,
  manifest: Manifest,
  allocation: PlanningAllocation,
) {
  fact(
    scope.requestId === intent.scope.requestId &&
      scope.intentDigest === intent.scope.intentDigest &&
      scope.candidateId === intent.scope.candidateId &&
      scope.attemptId ===
        digest({
          intentDigest: scope.intentDigest,
          attemptNumber: scope.attemptNumber,
        }) &&
      sealed.planned.purpose === "source-before" &&
      evidenceParent.claimId === sealed.index.claim.location.parentClaimId &&
      digest(sealed.planned) === digest(intent.source.manifest),
    "Sealed metadata reference differs from its immutable source attempt.",
  );
  const sameScope = (candidate: AttemptScope) =>
    digest(candidate) === digest(scope);
  const seal = store
    .mixedRecords()
    .filter(
      (row) =>
        row.kind === "native-evidence-sealed" &&
        sameScope(row.scope) &&
        digest(row.sealed) === digest(sealed) &&
        digest(row.binding) === digest(sealBinding),
    );
  const exactSeal = seal[0];
  fact(
    seal.length === 1 && exactSeal,
    "Expected one owned source-before seal for the active attempt.",
  );
  const index = allocation.scoped(() => {
    const parts: { blob: OwnedBlob; offset: number }[] = [];
    type Range = { attribute: number; offset: number; length: number };
    const rangesByOrdinal = new Map<number, Range[]>();
    let indexedBytes = 0;
    const reserveIndex = (bytes: number) => {
      allocation.add(bytes);
      indexedBytes += bytes;
    };
    let nextFrame = 8;
    const parser = new RepresentationReader(
      allocation,
      (tag, _ordinal, body) => {
        if (tag === 3) {
          const raw = Buffer.from(
            body.buffer,
            body.byteOffset,
            body.byteLength,
          );
          const ordinal = Number(raw.readBigUInt64BE(0));
          const attribute = raw.readUInt32BE(8);
          const header = 30 + raw.readUInt16BE(28);
          fact(
            manifest.entries[ordinal]?.attributes[attribute]?.rawNameBase64 ===
              raw.subarray(30, header).toString("base64"),
            "Sealed metadata attribute disagrees with the source row.",
          );
          if (body.length > header) {
            let ranges = rangesByOrdinal.get(ordinal);
            if (!ranges) {
              reserveIndex(256);
              ranges = [];
              rangesByOrdinal.set(ordinal, ranges);
            }
            reserveIndex(256);
            ranges.push({
              attribute,
              offset: nextFrame + 13 + header,
              length: body.length - header,
            });
          }
        }
        nextFrame += 13 + body.length;
      },
      { manifest, match: "exact" },
    );
    for (const { bytes, blob, offset } of sealedParts(
      store,
      sealed,
      sealedPartCheck(store, scope, sealed, store.recordPosition(exactSeal)),
    )) {
      reserveIndex(256 + unsharedAllocation(blob));
      parts.push({ blob, offset });
      parser.push(bytes);
    }
    const verified = parser.finishValidation("source-before");
    fact(
      digest(verified.planned) === digest(intent.source.manifest),
      "Sealed source-before rows differ from the bound source manifest.",
    );
    return { parts, rangesByOrdinal, indexedBytes };
  });
  allocation.add(index.indexedBytes);
  return <T>(
    entry: ManifestEntry,
    use: (replay: SealedMetadataReplay) => T,
  ): T =>
    store.withReadHandles(() =>
      allocation.scoped(() => {
        fact(
          entry === manifest.entries[entry.ordinal],
          "Metadata replay requires the bound source member.",
        );
        const { parts, rangesByOrdinal } = index;
        const ranges = rangesByOrdinal.get(entry.ordinal) ?? [];
        allocation.add(
          entry.attributes.reduce(
            (total, attribute) =>
              total + 512 + attribute.rawNameBase64.length * 2,
            0,
          ),
        );
        const attributes = entry.attributes.map((attribute) => {
          const slices: {
            file: RegularHandle;
            offset: number;
            byteLength: number;
          }[] = [];
          return {
            rawName: Buffer.from(attribute.rawNameBase64, "base64"),
            byteLength: Number(attribute.value.byteLength),
            sha256: attribute.value.sha256,
            slices,
          };
        });
        const opened = new Map<number, RegularHandle>();
        for (const range of ranges) {
          const attribute = attributes[range.attribute];
          fact(attribute, "Sealed metadata slice lacks its attribute.");
          let consumed = 0;
          while (consumed < range.length) {
            const offset = range.offset + consumed;
            const part = Math.floor(offset / nativeWindow);
            const chunk = parts[part];
            fact(
              chunk &&
                chunk.offset === part * nativeWindow &&
                offset < chunk.offset + Number(chunk.blob.byteLength),
              "Sealed metadata slice falls outside its part.",
            );
            let file = opened.get(part);
            if (!file) {
              file = openNativeOwned(store, chunk.blob, evidenceParent).file;
              opened.set(part, file);
            }
            const relative = offset - chunk.offset;
            const length = Math.min(
              range.length - consumed,
              Number(chunk.blob.byteLength) - relative,
            );
            allocation.add(256);
            attribute.slices.push({
              file,
              offset: relative,
              byteLength: length,
            });
            consumed += length;
          }
        }
        return use({
          attemptId: scope.attemptId,
          object: entry.object,
          acl: {
            byteLength: Number(entry.acl.byteLength),
            sha256: entry.acl.sha256,
          },
          attributes,
        });
      }),
    );
}
export function readSealedManifest(
  store: PublicationStore,
  sealed: SealedEvidence,
  allocation: PlanningAllocation,
): Manifest {
  const reader = new RepresentationReader(allocation);
  for (const bytes of readSealed(store, sealed)) reader.push(bytes);
  const manifest = reader.finish(sealed.planned.purpose);
  fact(
    digest(manifest.planned) === digest(sealed.planned),
    "Sealed representation descriptor differs.",
  );
  return manifest;
}

export function requireSealedRelation(
  store: PublicationStore,
  preservation: Preservation,
  source: Manifest,
  destination: Manifest,
): void {
  const scope = digest(preservation.scope);
  const preservationPosition = store.recordPosition(preservation);
  let relation: SealedEvidence | undefined;
  for (const row of store.mixedRecords().ofKind("native-evidence-sealed")) {
    if (
      row.scope.attemptId !== preservation.scope.attemptId ||
      row.sealed.planned.purpose !== "relation"
    )
      continue;
    fact(
      !relation &&
        digest(row.scope) === scope &&
        store.recordPosition(row) < preservationPosition,
      "Preservation lacks one prior relation sealed in its exact attempt.",
    );
    relation = row.sealed;
  }
  fact(relation, "Preservation has no sealed relation in its attempt.");
  const comparison = compareRepresentation(source, destination);
  fact(
    digest(source.planned) === digest(preservation.sourceBefore.planned) &&
      digest(destination.planned) ===
        digest(preservation.destination.planned) &&
      comparison.kind === preservation.result &&
      digest(comparison) === preservation.comparisonDigest,
    "Preservation comparison differs from its verified manifests.",
  );
  const expected = plannedStream(
    relationFrames(preservation.scope, source, destination, comparison),
    "relation",
    "native-relation/1",
  );
  fact(
    digest(relation.planned) === digest(expected),
    "Sealed relation differs from the exact preservation comparison.",
  );
  for (const bytes of readSealed(store, relation)) void bytes;
}

export function nativeIntent(
  store: PublicationStore,
  selector: { requestId: string } | { candidateId: string },
): NativeIntent | undefined {
  return store
    .mixedRecords()
    .findKind("native-copy-intent", (row) =>
      "requestId" in selector
        ? row.scope.requestId === selector.requestId
        : row.scope.candidateId === selector.candidateId,
    );
}
export function ownedAdmission(
  store: PublicationStore,
  intent: NativeIntent,
  allocation = new PlanningAllocation(),
): Admitted | undefined {
  return readVerifiedAdmission(store, intent, allocation)?.admission;
}

function readRetainedAdmissionReceipt(
  store: PublicationStore,
  intent: NativeIntent,
  expectedReceiptSha256?: string,
) {
  const admission = store
    .mixedRecords()
    .findKind(
      "native-source-admitted",
      (row) => row.scope.intentDigest === intent.scope.intentDigest,
    );
  if (!admission) return undefined;
  if (
    expectedReceiptSha256 !== undefined &&
    admission.receipt.sha256 !== expectedReceiptSha256
  )
    refuse(
      "evidence-mismatch",
      "Native source receipt differs from the retained evidence reference.",
    );
  const body = parseBytes(
    readNativeOwned(store, admission.receipt),
    validateNativeReceipt,
  );
  fact(
    digest(body.scope) === digest(admission.scope) &&
      digest(body.source) === digest(intent.source) &&
      body.releaseDigest === intent.releaseDigest &&
      body.mechanismDigest === intent.mechanismDigest &&
      body.plan.planned.sha256 === intent.plan.sha256,
    "Owned receipt immutable source/plan/release binding differs.",
  );
  const promotion = store.recordByDigest(body.promotionIntentDigest);
  const preservation =
    promotion?.kind === "native-promotion-intent" &&
    store.recordByDigest(promotion.preservationRecordDigest);
  fact(
    preservation &&
      preservation.kind === "native-preservation-durable" &&
      digest(preservation.scope) === digest(body.scope) &&
      preservation.result === body.preservation,
    "Owned receipt lacks its exact promotion and preservation records.",
  );
  return { admission, body, preservation };
}

export function readRetainedAdmissionManifest(
  store: PublicationStore,
  intent: NativeIntent,
  expected: {
    receiptSha256: string;
    manifestSha256: string;
    preservationPolicySha256: string;
  },
) {
  return store.withReadHandles(() => {
    const retained = readRetainedAdmissionReceipt(
      store,
      intent,
      expected.receiptSha256,
    );
    if (
      !retained ||
      retained.body.destination.planned.sha256 !== expected.manifestSha256 ||
      digest(retained.body.destination) !==
        digest(retained.preservation.destination) ||
      digest({
        schema: "native-artifact-plan-preservation-policy/1",
        policy: retained.body.policy,
      }) !== expected.preservationPolicySha256
    )
      refuse(
        "evidence-mismatch",
        "Exact retained native destination manifest is unavailable.",
      );
    return readSealedManifest(
      store,
      retained.body.destination,
      new PlanningAllocation(),
    );
  });
}

export function readVerifiedAdmission(
  store: PublicationStore,
  intent: NativeIntent,
  allocation: PlanningAllocation,
  expectedReceiptSha256?: string,
) {
  const retained = readRetainedAdmissionReceipt(
    store,
    intent,
    expectedReceiptSha256,
  );
  if (!retained) return undefined;
  const { admission, body, preservation } = retained;
  const envelope = readStrictDirectory(store, body.envelope.claimId);
  fact(
    envelope.claim && digest(envelope.claim) === digest(body.envelope),
    "Current envelope differs from its original receipt.",
  );
  allocation.scoped(() =>
    readSealedManifest(store, body.sourceAfter, allocation),
  );
  for (const evidence of [body.plan, body.differences, body.claims])
    for (const bytes of readSealed(store, evidence)) void bytes;
  const destination = readSealedManifest(store, body.destination, allocation);
  allocation.scoped(() =>
    requireSealedRelation(
      store,
      preservation,
      readSealedManifest(store, body.sourceBefore, allocation),
      destination,
    ),
  );
  requireOwnedDestination(store, envelope.handle, destination, allocation);
  return { admission, envelope: envelope.handle, destination, receipt: body };
}

export function readOwnedRetainedEvidence(
  store: PublicationStore,
  reference: NativeRetainedEvidence,
): Uint8Array {
  try {
    return readOwnedNativeMemberBytes(store, reference);
  } catch (error) {
    if (!(error instanceof NativeSourceFailure)) throw error;
    if (error.result.code === "source-changed")
      refuse(
        "evidence-mismatch",
        `Owned native Evidence source changed. ${error.message}`,
      );
    if (error.result.code === "capacity-exhausted")
      refuse(
        "unsupported-effect",
        `Owned native Evidence qualification exceeds current capacity. ${error.message}`,
      );
    refuse(
      "unsupported-effect",
      `Owned native Evidence source could not be qualified. ${error.message}`,
    );
  }
}

export function readOwnedNativeMemberBytes(
  store: PublicationStore,
  reference: Omit<NativeRetainedEvidence, "evidenceId">,
): Uint8Array {
  requireFileBytes(reference.bytes.byteLength);
  return store.withReadHandles(() =>
    readSealedRetainedMember(store, reference),
  );
}

function retainedMemberValue<T>(result: NativeResult<T>): T {
  if (result.kind === "native-failure" && result.code === "missing")
    refuseNative(
      "source-changed",
      "A sealed native member or ancestor is missing.",
    );
  return sourceValue(result);
}

function readSealedRetainedMember(
  store: PublicationStore,
  reference: Omit<NativeRetainedEvidence, "evidenceId">,
): Uint8Array {
  const source = requireRetainedMemberAdmission(store, reference);
  return readSealedMember(store, source, reference);
}

type RetainedMemberReference = Omit<NativeRetainedEvidence, "evidenceId">;

function requireRetainedMemberAdmission(
  store: PublicationStore,
  reference: Pick<
    RetainedMemberReference,
    "sourceCandidateId" | "sourceReceiptSha256"
  >,
) {
  store.guard();
  const intent = nativeIntent(store, {
    candidateId: reference.sourceCandidateId,
  });
  const source =
    intent &&
    readVerifiedAdmission(
      store,
      intent,
      new PlanningAllocation(),
      reference.sourceReceiptSha256,
    );
  if (!source)
    refuse("unknown-candidate", "Native source is not admitted by this owner.");
  return source;
}

type NamedPlacementSourceReference = Pick<
  RetainedMemberReference,
  "sourceCandidateId" | "sourceReceiptSha256"
> & { manifestSha256: string };

export function requireOwnedNamedPlacementSource(
  store: PublicationStore,
  reference: NamedPlacementSourceReference,
) {
  const source = requireRetainedMemberAdmission(store, reference);
  if (source.destination.planned.sha256 !== reference.manifestSha256)
    refuse(
      "evidence-mismatch",
      "Owned named placement source manifest differs.",
    );
  return source;
}

export function withOwnedNamedPlacementMembers<T>(
  store: PublicationStore,
  reference: NamedPlacementSourceReference,
  run: (
    openMember: (
      member: Omit<
        RetainedMemberReference,
        "sourceCandidateId" | "sourceReceiptSha256"
      > & { memberSha256: string },
    ) => NamedPlacementDonor,
  ) => T,
): T {
  return store.withReadHandles(() => {
    const source = requireOwnedNamedPlacementSource(store, reference);
    return run((member) => {
      if (
        digest(source.destination.entries[member.ordinal] ?? null) !==
        member.memberSha256
      )
        refuse(
          "evidence-mismatch",
          "Owned named placement source member differs.",
        );
      const { entry, root, ancestors } = sealedMemberAncestry(
        source.destination,
        member,
      );
      store.guard();
      const epoch = (part: ManifestEntry) => ({
        object: part.object,
        mode: part.mode,
        gid: Number(part.gid),
        modifiedNs: part.mtimeNs,
        changedNs: part.ctimeNs,
      });
      return {
        envelope: source.envelope,
        root: epoch(root),
        path: [...ancestors.reverse(), entry].map((part) => ({
          name: nativeValue(
            store.native.component(
              Buffer.from(part.rawNameBase64 ?? "", "base64"),
            ),
          ),
          ...epoch(part),
        })),
        ambientProvenance: entry.attributes.length !== 0,
      };
    });
  });
}

function sealedMemberAncestry(
  destination: Manifest,
  reference: Omit<
    RetainedMemberReference,
    "sourceCandidateId" | "sourceReceiptSha256"
  >,
) {
  const entry = destination.entries[reference.ordinal];
  const path = destination.paths[reference.ordinal];
  if (
    !entry ||
    entry.object.kind !== "regular" ||
    !path ||
    digest(path) !== digest(reference.rawPathComponents) ||
    entry.data.byteLength !== String(reference.bytes.byteLength) ||
    entry.data.sha256 !== reference.bytes.byteSha256
  )
    refuse(
      "evidence-mismatch",
      "Retained evidence differs from the sealed native member.",
    );
  const root = destination.entries[0];
  if (!root || root.object.kind !== "directory")
    refuse("evidence-mismatch", "Sealed native source root is absent.");
  const ancestors: ManifestEntry[] = [];
  let parentOrdinal = entry.parentOrdinal;
  while (parentOrdinal !== 0) {
    const ancestor =
      parentOrdinal === null ? undefined : destination.entries[parentOrdinal];
    if (
      !ancestor ||
      ancestor.object.kind !== "directory" ||
      !ancestor.rawNameBase64
    )
      refuse(
        "evidence-mismatch",
        "Sealed native member ancestry is incomplete.",
      );
    ancestors.push(ancestor);
    parentOrdinal = ancestor.parentOrdinal;
  }
  return { entry, root, ancestors };
}

export function isNamedPlacementDonorDirectory(entry: ManifestEntry): boolean {
  return (
    entry.object.kind === "directory" &&
    (entry.mode === 0o700 ||
      (entry.mode === 0o755 &&
        entry.flags === 0 &&
        entry.acl.byteLength === "0"))
  );
}

function openSealedMember(
  store: PublicationStore,
  source: ReturnType<typeof requireRetainedMemberAdmission>,
  reference: Omit<
    RetainedMemberReference,
    "sourceCandidateId" | "sourceReceiptSha256"
  >,
) {
  const { entry, root, ancestors } = sealedMemberAncestry(
    source.destination,
    reference,
  );
  const { envelope } = source;
  const uid = String(process.geteuid?.());
  if (
    entry.uid !== uid ||
    entry.mode !== 0o600 ||
    entry.linkCount !== "1" ||
    [root, ...ancestors].some(
      (ancestor) => ancestor.uid !== uid || ancestor.mode !== 0o700,
    )
  )
    refuse(
      "unsupported-effect",
      "Native retained Evidence requires owner-private 0700 directories and one 0600 regular file with a single link.",
    );
  let parent = store.keep(
    retainedMemberValue(
      store.native.openDirectoryNoFollow(envelope, store.name("payload")),
    ),
  );
  if (
    !sameObject(
      retainedMemberValue(store.native.observe(parent)).object,
      root.object,
    )
  )
    refuseNative(
      "source-changed",
      "The sealed native source root was replaced.",
    );

  for (const ancestor of ancestors.reverse()) {
    const name = nativeValue(
      store.native.component(
        Buffer.from(ancestor.rawNameBase64 ?? "", "base64"),
      ),
    );
    const directory = store.keep(
      retainedMemberValue(store.native.openDirectoryNoFollow(parent, name)),
    );
    if (
      !sameObject(
        retainedMemberValue(store.native.observe(directory)).object,
        ancestor.object,
      )
    )
      refuseNative(
        "source-changed",
        "A sealed native member ancestor was replaced.",
      );
    parent = directory;
  }
  const leaf = nativeValue(
    store.native.component(Buffer.from(entry.rawNameBase64 ?? "", "base64")),
  );
  const file = store.keep(
    retainedMemberValue(store.native.openRegularNoFollow(parent, leaf, "read")),
  );
  if (
    !sameObject(
      retainedMemberValue(store.native.observe(file)).object,
      entry.object,
    )
  )
    refuseNative("source-changed", "The sealed native member was replaced.");
  return { file, entry };
}

function readSealedMember(
  store: PublicationStore,
  source: ReturnType<typeof requireRetainedMemberAdmission>,
  reference: Omit<
    RetainedMemberReference,
    "sourceCandidateId" | "sourceReceiptSha256"
  >,
): Uint8Array {
  const { file } = openSealedMember(store, source, reference);
  const bytes = retainedMemberValue(
    store.native.readBounded({
      file,
      maximumBytes: maximumFileBytes,
      exactLength: reference.bytes.byteLength,
    }),
  );
  if (sha256(bytes) !== reference.bytes.byteSha256)
    refuseNative(
      "source-changed",
      "Current native member bytes differ from the seal.",
    );
  store.guard();
  return bytes;
}

export function requireOwnedDestination(
  store: PublicationStore,
  envelope: DirectoryHandle,
  destination: Manifest,
  allocation: PlanningAllocation,
): void {
  const root = destination.entries[0];
  fact(root, "Owned destination root is missing.");
  const opened = store.native.openAdmittedSourceSync({
    envelope,
    root: root.object,
  });
  if (opened.kind === "native-failure" && opened.code === "missing")
    refuseNative("source-changed", "Owned destination root is absent.");
  const source = sourceValue(opened);
  const reader = new RepresentationReader(allocation, undefined, {
      manifest: destination,
      match: "stable",
    }),
    cursor = sourceValue(store.native.beginScanSync({ capability: source }));
  for (const bytes of scanWindows(store.native, cursor)) reader.push(bytes);
  reader.finishValidation("destination");
}
export function admittedResult(
  admission: Admitted,
  replayed: boolean,
): Success {
  return {
    kind: "admitted",
    candidateId: admission.scope.candidateId,
    receipt: admission.receipt,
    replayed,
    output: "checked-current",
    externalSource: "not-revalidated",
    readiness: "immutable-migration-source-only",
  };
}
export function inspectNative(
  store: PublicationStore,
  selector: { requestId: string } | { candidateId: string },
): AcquisitionInspectResult {
  const intent = nativeIntent(store, selector);
  if (!intent)
    return { kind: "absent", readiness: "not-admitted", effects: [] };
  try {
    const owned = ownedAdmission(store, intent);
    if (owned)
      return {
        kind: "source-only",
        candidateId: intent.scope.candidateId,
        receipt: owned.receipt,
        historicalSourceBinding: intent.source.bindingDigest,
        currentOutput: "owned-checked",
        externalSource: "not-revalidated",
        readiness: "immutable-migration-source-only",
        effects: [],
      };
    const records = store.mixedRecords(),
      last = records.findLast(
        (r) =>
          r.schemaVersion === 2 &&
          "scope" in r &&
          r.scope.intentDigest === intent.scope.intentDigest,
      );
    const phase =
      last?.kind === "native-attempt-retained"
        ? "retained"
        : last?.kind.startsWith("native-receipt-")
          ? "receipt-pending"
          : last?.kind.startsWith("native-promotion-")
            ? "promotion-pending"
            : last?.kind === "native-preservation-durable"
              ? "representation-verified"
              : last?.kind.startsWith("payload-metadata-")
                ? "metadata-pending"
                : last?.kind.startsWith("payload-")
                  ? "copying"
                  : records.findKind(
                        "native-stage-reserved",
                        (row) =>
                          row.scope.intentDigest === intent.scope.intentDigest,
                      )
                    ? "stage-reserved"
                    : "source-bound";
    return {
      kind: "pending",
      scope: intent.scope,
      phase,
      historicalSourceBinding: intent.source.bindingDigest,
      currentOutput: "unavailable",
      effects: [],
    };
  } catch (error) {
    if (
      error instanceof NativeSourceFailure &&
      error.result.code === "capacity-exhausted"
    )
      return error.result;
    if (
      (error instanceof NativeSourceFailure &&
        (error.result.code === "source-changed" ||
          error.result.code === "unsupported-representation")) ||
      (error instanceof PublicationFailure &&
        error.result.kind === "refused" &&
        error.result.code === "root-replaced")
    )
      return { kind: "refused", code: "output-changed", effects: [] };
    throw error;
  }
}
