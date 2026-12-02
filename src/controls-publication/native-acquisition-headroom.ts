import type {
  AttemptScope,
  NativeIntent,
  Record as NativeRecord,
  Scope,
} from "./generated/native-source-contract-1.js";
import type { DirectoryHandle } from "./native-contract.js";
import { indexParts, optionalEvidenceChunk } from "./native-source-capacity.js";
import {
  fact,
  nativeWindow,
  refuseNative,
  sourceValue,
} from "./native-source-framing.js";
import type { AcquisitionPlan } from "./native-source-plan.js";
import { copyAttempt } from "./native-source-scope.js";
import { type PublicationStore, sameObject } from "./store.js";

// Strict control, receipt, and scan handles outside the guarded path traversal.
const copyPhaseDescriptors = 12;
export type CopyVolume = { volumeUuid: string; device: string };

export function requireCopyVolume(
  store: PublicationStore,
  directory: DirectoryHandle,
  expected: CopyVolume,
): void {
  const object = store.observation(directory).object;
  if (
    object.volumeUuid !== expected.volumeUuid ||
    object.device !== expected.device
  )
    refuseNative(
      "unsupported-representation",
      "Native stage and promotion must share the forecast filesystem.",
    );
}

export function nextCopyAttempt(
  store: PublicationStore,
  scope: Scope,
): AttemptScope {
  const history = store.mixedRecords();
  const last = history.findKind(
    "native-stage-reserved",
    (record) => record.scope.intentDigest === scope.intentDigest,
    true,
  );
  const retired =
    last &&
    history.findKind(
      "native-attempt-retained",
      (record) => record.scope.attemptId === last.scope.attemptId,
    );
  return copyAttempt(
    scope,
    (last?.scope.attemptNumber ?? 1) + (retired ? 1 : 0),
  );
}

function remainingDestinationBytes(
  store: PublicationStore,
  plan: AcquisitionPlan,
  intent: NativeIntent,
  attempt: AttemptScope,
): bigint {
  const { layout, poolChunks, physical } = plan.escrow;
  const { maximumAttempts, retainedBytes } = intent.reservation;
  const window = BigInt(nativeWindow);
  const optionalBytes = BigInt(poolChunks) * window;
  const fixedBytes = BigInt(retainedBytes) - optionalBytes;
  fact(
    fixedBytes >= 0n && fixedBytes % BigInt(maximumAttempts) === 0n,
    "The frozen disk forecast has no exact per-attempt allowance.",
  );
  const futureAttempts = maximumAttempts - attempt.attemptNumber + 1;
  let bytes =
    BigInt(futureAttempts) *
      (fixedBytes / BigInt(maximumAttempts) + physical.payloadBytes) +
    optionalBytes;
  const history = store.mixedRecords();
  const sealedPurposes = new Set<string>();
  for (const row of history.ofKind("native-evidence-sealed")) {
    if (row.scope.attemptId !== attempt.attemptId) continue;
    const { purpose } = row.sealed.planned;
    const bound = layout.get(purpose);
    fact(
      bound && !sealedPurposes.has(purpose),
      "Retained evidence has no unique frozen disk allowance.",
    );
    sealedPurposes.add(purpose);
    bytes -= BigInt(bound.baseChunks + indexParts(bound.chunks)) * window;
  }
  for (const row of history.ofKind("payload-effect-durable")) {
    if (row.scope.attemptId === attempt.attemptId)
      bytes -= BigInt(row.byteLength);
  }
  for (const row of history.ofKind("native-evidence-intent")) {
    if (row.scope.intentDigest !== attempt.intentDigest) continue;
    const purpose = optionalEvidenceChunk(
      layout,
      Buffer.from(row.binding.location.rawNameBase64, "base64").toString(
        "utf8",
      ),
    );
    if (
      purpose &&
      (row.scope.attemptNumber < attempt.attemptNumber ||
        (row.scope.attemptId === attempt.attemptId &&
          sealedPurposes.has(purpose)))
    )
      bytes -= window;
  }
  fact(bytes >= 0n, "Retained writes exceeded the frozen disk forecast.");
  return bytes;
}

function openPresentDirectory(
  store: PublicationStore,
  parent: DirectoryHandle,
  name: string,
): DirectoryHandle | undefined {
  const component = store.name(name);
  const observed = sourceValue(store.native.observeAt(parent, component));
  if (observed.kind === "absent") return undefined;
  const handle = store.keep(
    sourceValue(store.native.openDirectoryNoFollow(parent, component)),
  );
  fact(
    sameObject(store.observation(handle).object, observed.observation.object),
    "The destination changed during capacity observation.",
  );
  return handle;
}

function remainingSettlementLedgerBytes(
  store: PublicationStore,
  plan: AcquisitionPlan,
  preserved: Extract<NativeRecord, { kind: "native-preservation-durable" }>,
) {
  const remaining = new Map([
    ["native-promotion-intent", 1],
    ["native-promotion-observed", 1],
    ["native-promotion-parent-durable", 2],
    ["native-receipt-intent", 1],
    ["native-receipt-claimed", 1],
    ["native-receipt-settled", 1],
    ["native-source-admitted", 1],
    // The envelope and the receipt both use the generated store promotion.
    ["file-claimed", 1],
    ["promotion-intent", 2],
    ["promotion-observed", 2],
  ]);
  const { attemptId, intentDigest } = preserved.scope;
  const position = store.recordPosition(preserved);
  fact(position >= 0, "Durable preservation has no retained ledger position.");
  for (const row of store.mixedRecords().from(position + 1)) {
    const count = remaining.get(row.kind);
    if (count === undefined) continue;
    const scoped =
      row.schemaVersion === 2
        ? "scope" in row &&
          "attemptId" in row.scope &&
          row.scope.attemptId === attemptId
        : "attemptId" in row &&
          row.attemptId === `a${attemptId}` &&
          "requestId" in row &&
          row.requestId === `n${intentDigest}`;
    if (scoped) {
      fact(count > 0, "Retained settlement exceeds its frozen event count.");
      remaining.set(row.kind, count - 1);
    }
  }
  let bytes = 0;
  for (const [kind, count] of remaining) {
    const bound = plan.capacity.breakdown.find((row) => row.kind === kind);
    fact(
      bound && bound.count >= count,
      "Settlement event has no frozen byte allowance.",
    );
    bytes += count * bound.maximumEncodedEventBytes;
  }
  return bytes;
}

export function requireAcquisitionHeadroom(input: {
  store: PublicationStore;
  plan: AcquisitionPlan;
  intent: NativeIntent;
  attempt: AttemptScope;
  ledgerBytes: number;
}): CopyVolume {
  const { store, plan, intent, attempt, ledgerBytes } = input;
  const { payloadDescriptors, metadataDescriptors } = plan.escrow.physical;
  const preserved = store
    .mixedRecords()
    .findKind(
      "native-preservation-durable",
      (row) => row.scope.attemptId === attempt.attemptId,
    );
  const depth = plan.manifest.paths.reduce(
    (maximum, path) => Math.max(maximum, path.length),
    0,
  );
  // Settlement can still rewrite the exact receipt in its retained staging slot.
  const destinationBytes = preserved
    ? 65536n
    : remainingDestinationBytes(store, plan, intent, attempt);
  const remainingLedgerBytes = preserved
    ? Math.min(
        ledgerBytes,
        remainingSettlementLedgerBytes(store, plan, preserved),
      )
    : ledgerBytes;
  const additionalDescriptors =
    copyPhaseDescriptors +
    (preserved
      ? depth
      : payloadDescriptors + Math.max(depth, metadataDescriptors));
  return store.withReadHandles(() => {
    const sources = openPresentDirectory(
      store,
      store.namespace,
      "native-sources",
    );
    const destination = sources ?? store.namespace;
    const { volumeUuid, device } = store.observation(destination).object;
    const volume = { volumeUuid, device };
    const staging = sources && openPresentDirectory(store, sources, ".staging");
    const reserved =
      staging && openPresentDirectory(store, staging, attempt.attemptId);
    const final =
      sources && openPresentDirectory(store, sources, attempt.candidateId);
    for (const handle of [staging, reserved, final]) {
      if (handle) requireCopyVolume(store, handle, volume);
    }
    const headroom = sourceValue(
      store.native.acquisitionHeadroomSync({
        owner: store.anchor,
        destination,
        ledger: store.ledger,
        additionalDescriptors,
        destinationBytes,
        ledgerBytes: BigInt(remainingLedgerBytes),
      }),
    );
    if (headroom === "descriptors")
      refuseNative(
        "capacity-exhausted",
        "The native copy plan exceeds current open-file headroom.",
      );
    if (headroom === "space")
      refuseNative(
        "capacity-exhausted",
        "The native copy plan exceeds currently available filesystem space.",
      );
    return volume;
  });
}
