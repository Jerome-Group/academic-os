import type {
  PhysicalClaim,
  PublicationRecord,
} from "./generated/publication-contract-1.js";
import type { MixedRecord } from "./schema.js";

type BridgeClaimRecord = Extract<
  PublicationRecord,
  {
    kind:
      | "directory-claimed"
      | "file-claimed"
      | "promotion-intent"
      | "stage-claimed";
  }
>;

export const nativeBridgeInlineAclLimit = 512;
export const nativeCopyRequestAllocation = 1024;
// Covers the retained positions, bindings, metadata accessor and shallow wrappers.
// The exact ACL bytes are bounded by the existing per-event read window.
export const nativeBridgeReferenceAllocation = 8192;
export const nativeBridgeWrapperAllocation = 6144;

const referenceSize = 8 + 4 + 32 + 32;
const referencesPerBlock = 16;
const digestSize = 32;
const blockAllocation = referenceSize * referencesPerBlock + 512;

export class NativeLedgerReferences {
  private readonly blocks: Buffer[] = [];
  private count = 0;

  constructor(private readonly reserve: (bytes: number) => void) {}

  static allocationFor(rows: number): number {
    return Math.ceil(rows / referencesPerBlock) * blockAllocation;
  }

  nextAllocation(): number {
    return this.count % referencesPerBlock === 0 ? blockAllocation : 0;
  }

  retain(
    position: number,
    length: number,
    eventSha256: string,
    recordSha256: string,
  ): number {
    const index = this.count;
    const slot = index % referencesPerBlock;
    if (slot === 0) {
      this.reserve(this.nextAllocation());
      this.blocks.push(Buffer.alloc(referenceSize * referencesPerBlock));
    }
    const bytes = this.blocks.at(-1);
    if (!bytes) throw new Error("Native ledger reference block is missing.");
    const offset = slot * referenceSize;
    bytes.writeBigUInt64BE(BigInt(position), offset);
    bytes.writeUInt32BE(length, offset + 8);
    bytes.write(eventSha256, offset + 12, digestSize, "hex");
    bytes.write(recordSha256, offset + 12 + digestSize, digestSize, "hex");
    this.count++;
    return index;
  }

  get(index: number) {
    const { bytes, offset } = this.slot(index);
    return {
      position: Number(bytes.readBigUInt64BE(offset)),
      length: bytes.readUInt32BE(offset + 8),
      eventSha256: bytes.toString("hex", offset + 12, offset + 12 + digestSize),
      recordSha256: this.recordDigest(index),
    };
  }

  recordDigest(index: number): string {
    const { bytes, offset } = this.slot(index);
    return bytes.toString(
      "hex",
      offset + 12 + digestSize,
      offset + referenceSize,
    );
  }

  private slot(index: number) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.count)
      throw new Error("Native ledger reference has no retained slot.");
    const bytes = this.blocks[Math.floor(index / referencesPerBlock)];
    if (!bytes)
      throw new Error("Native ledger reference has no retained slot.");
    return { bytes, offset: (index % referencesPerBlock) * referenceSize };
  }
}

export function nativeBridgeClaim(
  record: MixedRecord,
  nativeRequests: ReadonlySet<string>,
): BridgeClaimRecord | undefined {
  if (
    record.schemaVersion !== 1 ||
    !("requestId" in record) ||
    !nativeRequests.has(record.requestId)
  )
    return undefined;
  switch (record.kind) {
    case "directory-claimed":
    case "file-claimed":
    case "promotion-intent":
    case "stage-claimed":
      return record;
  }
}

export function bridgePhysicalClaim(record: BridgeClaimRecord): PhysicalClaim {
  switch (record.kind) {
    case "directory-claimed":
      return record.directory;
    case "file-claimed":
      return record.file;
    case "promotion-intent":
      return record.source;
    case "stage-claimed":
      return record.stage;
  }
}

export function replaceBridgeClaim(
  record: BridgeClaimRecord,
  claim: PhysicalClaim,
): BridgeClaimRecord {
  switch (record.kind) {
    case "directory-claimed":
      return { ...record, directory: claim };
    case "file-claimed":
      return { ...record, file: claim };
    case "promotion-intent":
      return { ...record, source: claim };
    case "stage-claimed":
      return { ...record, stage: claim };
  }
}

export function bridgeWithoutAcl(
  record: BridgeClaimRecord,
  inlineAclBytes = "",
): BridgeClaimRecord {
  const claim = bridgePhysicalClaim(record);
  return replaceBridgeClaim(record, {
    ...claim,
    metadata: { ...claim.metadata, aclBytesBase64: inlineAclBytes },
  });
}

export function bridgeReplayAllocation(
  record: MixedRecord,
  nativeRequests: ReadonlySet<string>,
  measure: (value: MixedRecord) => number,
  maximum = false,
): number {
  const claim = nativeBridgeClaim(record, nativeRequests);
  if (!claim) return measure(record);
  if (maximum)
    return (
      measure(bridgeWithoutAcl(claim, "A".repeat(nativeBridgeInlineAclLimit))) +
      nativeBridgeReferenceAllocation
    );
  return bridgePhysicalClaim(claim).metadata.aclBytesBase64.length <=
    nativeBridgeInlineAclLimit
    ? measure(record)
    : measure(bridgeWithoutAcl(claim)) + nativeBridgeReferenceAllocation;
}
