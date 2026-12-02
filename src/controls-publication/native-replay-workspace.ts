import { NativeLedgerReferences } from "./native-bridge-replay.js";
import { acquisitionKinds } from "./native-source-scope.js";
import { replayRowWorkspace, unsharedAllocation } from "./replay-allocation.js";
import type { MixedRecord } from "./schema.js";

const stringStorage = (length: number) => 64 + 2 * length;
const mapEntry = 256;
const digestEntry = mapEntry + stringStorage(64);
const compoundClaimEntry = mapEntry + stringStorage(64 + 1 + 64);
const logicalOperationEntry = mapEntry + stringStorage(64 + 1 + 64 + 1 + 64);
const positionSlots = 32;
const claimReference = digestEntry + 64 + 6 * 256 + 3 * stringStorage(64);

const compactRowWorkspace =
  positionSlots + // packed history pointer and growth
  digestEntry + // exact record offset lookup
  mapEntry + // weak key for a decoded row
  digestEntry + // replay event lookup
  positionSlots + // per-kind replay position
  digestEntry + // validated native record for mixed dispatch
  logicalOperationEntry; // scoped operation-to-digest lookup

export const maximumNativeLedgerSlice = 256 * 1024;
export const nativeDecoderWorkspace = 16 * 1024 * 1024;

export function compactReferenceAllocation(rows: number): number {
  return rows === 0
    ? 0
    : nativeDecoderWorkspace + NativeLedgerReferences.allocationFor(rows);
}

export function compactAcquisitionRecord(
  record: MixedRecord,
  length: number,
): boolean {
  return (
    record.schemaVersion === 2 &&
    record.kind !== "native-copy-intent" &&
    "scope" in record &&
    acquisitionKinds.has(record.kind) &&
    length < maximumNativeLedgerSlice
  );
}

export function acquisitionRowWorkspace(
  record: MixedRecord,
  compact: boolean,
): number {
  if (!compact) return replayRowWorkspace;

  // These values remain reachable through the acquisition reducer. The other
  // record fields are verified against the physical ledger and then released.
  let state = 0;
  switch (record.kind) {
    case "native-stage-reserved":
      state = digestEntry + unsharedAllocation(record);
      break;
    case "native-strict-claim-bound":
    case "native-promotion-observed":
      state = claimReference;
      break;
    case "payload-entry-intent":
      state = 2 * compoundClaimEntry;
      break;
    case "payload-object-claimed":
      state = claimReference + mapEntry + stringStorage(192);
      break;
    case "native-stage-parent-durable":
    case "payload-entry-parent-durable":
    case "payload-effect-durable":
    case "native-source-admitted":
    case "native-attempt-retained":
      state = digestEntry;
      break;
    case "payload-metadata-intent":
      state = 2 * digestEntry + 64 + 2 * 256;
      break;
    case "payload-metadata-durable":
      state = stringStorage(64);
      break;
    case "native-evidence-sealed":
      state = compoundClaimEntry + unsharedAllocation(record.sealed);
      break;
  }
  return compactRowWorkspace + state;
}
