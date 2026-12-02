import {
  bridgeReplayAllocation,
  nativeCopyRequestAllocation,
} from "./native-bridge-replay.js";
import { digest, encodePublication } from "./codec.js";
import { recover } from "./failure.js";
import type {
  AttemptScope,
  NativeIntent,
  Record as NativeRecord,
  Reservation,
  Scope,
  StrictClaim,
  PayloadClaim,
  SealedEvidence,
  OwnedBlob,
} from "./generated/native-source-contract-1.js";
import { createOperationPlan } from "./native-operation-plan.js";
import {
  acquisitionRowWorkspace,
  compactAcquisitionRecord,
  compactReferenceAllocation,
} from "./native-replay-workspace.js";
import {
  evidenceEscrow,
  optionalEvidenceChunk,
} from "./native-source-capacity.js";
import {
  acquisitionKinds,
  commonClaim,
  copyAttempt,
  envelopeClaimId,
  evidenceClaimId,
  mechanismDigest,
  nativeReceiptName,
  nativeReceiptStagingNames,
  payloadClaimId,
} from "./native-source-scope.js";
import { validateAttemptScope, type MixedRecord } from "./schema.js";
import {
  fact,
  framedJson,
  plannedStream,
  type PlanningAllocation,
  type Manifest,
} from "./native-source-framing.js";
import { physical } from "./native-preservation.js";
import {
  internedKeyAllocation,
  maximumReplayAllocation,
} from "./replay-allocation.js";
import type { PublicationStore } from "./store.js";
import { readSetterObservations } from "./native-setter-evidence.js";

export type AcquisitionPlan = {
  operations: ReturnType<typeof createOperationPlan>;
  capacity: {
    reservation: Reservation;
    allocation: number;
    workspace: number;
    compactRows: number;
    breakdown: CapacityRow[];
  };
  limits: Map<string, number>;
  escrow: ReturnType<typeof evidenceEscrow>;
  namespace: string;
  roots: { sources: string; staging: string };
  manifest: Manifest;
};
export type CapacityRow = {
  kind: string;
  count: number;
  maximumEncodedEventBytes: number;
  ledgerBytes: number;
  allocationBytes: number;
  workspaceBytes: number;
};
export type CapacityObservation =
  | {
      kind: "bounds";
      memberships: number;
      sourceBytes: number;
      unknownProvenanceBytes: number;
      unknownProvenanceFrameOverhead: number;
      evidenceBounds: Record<string, number>;
      nativeCatalogBytes: number;
      nativeCursorBytes: number;
      framingWorkspaceBytes: number;
      jsDescriptorLimitBytes: number;
    }
  | {
      kind: "projection";
      operationCount: number;
      planningAllocationBytes: number;
      capacity: AcquisitionPlan["capacity"];
    };
export function planAcquisition(input: {
  scope: Scope;
  manifest: Manifest;
  namespace: string;
  allocation: PlanningAllocation;
  availableReplayBytes?: number;
  retainedEventCount?: number;
  sourceAccessTimesWidth?: number;
  observe?: (observation: CapacityObservation) => void;
}): AcquisitionPlan {
  const { scope, manifest, namespace, allocation } = input;
  const roots = {
    sources: commonClaim(namespace, "native-sources"),
    staging: commonClaim(namespace, "native-sources/.staging"),
  };
  const escrow = evidenceEscrow(
    manifest,
    input.availableReplayBytes ?? maximumReplayAllocation,
    input.retainedEventCount,
    input.sourceAccessTimesWidth,
  );
  const { layout, poolChunks, capacity } = escrow;
  const evidenceBounds = Object.fromEntries(
    [...layout].map(([purpose, slot]) => [purpose, slot.bytes]),
  );
  const dataBytes = Number(manifest.planned.byteLength);
  const provenanceFrameOverhead =
    512 * (13 + 30 + Buffer.byteLength("com.apple.provenance"));
  input.observe?.({
    kind: "bounds",
    memberships: manifest.entries.length,
    sourceBytes: dataBytes,
    unknownProvenanceBytes: manifest.entries.length * 33554432,
    unknownProvenanceFrameOverhead:
      manifest.entries.length * provenanceFrameOverhead,
    evidenceBounds,
    nativeCatalogBytes: 67108864,
    nativeCursorBytes: 67108864,
    framingWorkspaceBytes: 16777216,
    jsDescriptorLimitBytes: 117440512,
  });
  const operations = createOperationPlan({
    scope,
    manifest,
    namespace,
    roots,
    layout,
    allocation,
  });
  const limits = new Map(
    [...layout].map(([purpose, slot]) => [purpose, slot.bytes]),
  );
  const counts = new Map<string, number>([["NativeIntent", 1]]);
  const count = (kind: string, rows = 1) =>
    counts.set(kind, (counts.get(kind) ?? 0) + rows);
  let optional = 0,
    generatedFiles = 0,
    generatedDirectories = 0,
    operationsSeen = 0;
  for (const operation of operations) {
    operationsSeen++;
    const name = Buffer.from(
      operation.binding.location.rawNameBase64,
      "base64",
    ).toString("utf8");
    if (operation.binding.effect === "write-evidence") {
      if (optionalEvidenceChunk(layout, name)) {
        optional++;
        continue;
      }
      generatedFiles++;
    }
    if (operation.binding.effect === "receipt") generatedFiles++;
    if (operation.binding.effect === "create-envelope") generatedDirectories++;
    for (const kind of operation.permittedRecords) count(kind);
  }
  for (const kind of [
    "native-evidence-intent",
    "native-evidence-claimed",
    "native-evidence-durable",
  ])
    count(kind, poolChunks);
  fact(
    [...escrow.counts].every(
      ([kind, planned]) => (counts.get(kind) ?? 0) === planned,
    ) &&
      [...counts].every(
        ([kind, planned]) => escrow.counts.get(kind) === planned,
      ) &&
      optional === poolChunks * 2 * 3 &&
      operationsSeen === escrow.operations &&
      generatedFiles + poolChunks === escrow.parts + 3 &&
      generatedDirectories === 12,
    "Finite native operation grammar does not match the frozen recovery reservation.",
  );
  input.observe?.({
    kind: "projection",
    operationCount: operationsSeen,
    planningAllocationBytes: allocation.byteLength,
    capacity,
  });
  return { operations, capacity, limits, escrow, namespace, roots, manifest };
}
export function reserveAcquisitionSuffix(
  store: PublicationStore,
  intent: NativeIntent,
  plan: AcquisitionPlan,
): number {
  const key = `native-copy:${intent.scope.intentDigest}`;
  const reserved = store.reservedCompletionBytes(key);
  if (reserved !== undefined) return reserved;
  const reservation = plan.capacity.reservation;
  fact(
    digest(reservation) === digest(intent.reservation),
    "Retained acquisition reservation differs from the finite plan.",
  );
  let bytes = Number(reservation.ledgerBytes),
    rows = Number(reservation.eventCount),
    allocation = plan.capacity.allocation,
    workspace = plan.capacity.workspace,
    compactSpent = 0;
  const allocationKeys = new Set<string>();
  const bridgeRequests = new Set(["n" + intent.scope.intentDigest]);
  for (const record of store.mixedRecords())
    if (
      (record.kind === "native-copy-intent" &&
        record.scope.intentDigest === intent.scope.intentDigest) ||
      (record.schemaVersion === 2 &&
        "scope" in record &&
        record.scope.intentDigest === intent.scope.intentDigest) ||
      (record.schemaVersion === 1 &&
        "requestId" in record &&
        record.requestId === `n${intent.scope.intentDigest}`)
    ) {
      const encodedLength = encodePublication({
        schemaVersion: 1,
        sequence: Number.MAX_SAFE_INTEGER,
        previousEventByteSha256: "f".repeat(64),
        record,
      }).byteLength;
      bytes -= encodedLength + 1;
      rows--;
      const compact = compactAcquisitionRecord(record, encodedLength);
      workspace -= acquisitionRowWorkspace(record, compact);
      if (compact) compactSpent++;
      else
        allocation -=
          bridgeReplayAllocation(record, bridgeRequests, (row) =>
            internedKeyAllocation(row, allocationKeys),
          ) +
          (record.kind === "native-copy-intent"
            ? nativeCopyRequestAllocation
            : 0);
    }
  const remainingCompact = plan.capacity.compactRows - compactSpent;
  fact(
    remainingCompact >= 0,
    "Retained compact rows exceeded the acquisition reserve.",
  );
  allocation +=
    store.compactAcquisitionAllocation(remainingCompact) -
    compactReferenceAllocation(plan.capacity.compactRows);
  store.reserveCompletion(
    { bytes, rows, allocation, workspace },
    key,
    "interned-keys",
  );
  return bytes;
}
export function planEvidence(plan: AcquisitionPlan) {
  return plannedStream(
    framedJson(4, plan.operations),
    "operation-plan",
    "native-plan/1",
  );
}

function findIn<T>(
  rows: Iterable<T>,
  matches: (row: T) => boolean,
): T | undefined {
  for (const row of rows) if (matches(row)) return row;
}

function someIn<T>(rows: Iterable<T>, matches: (row: T) => boolean): boolean {
  return findIn(rows, matches) !== undefined;
}

export function validateAcquisitionHistory(
  store: Pick<PublicationStore, "mixedRecords" | "recordDigest">,
): Set<string> {
  const history = store.mixedRecords();
  const replay = createAcquisitionReplay(
    (record) => store.recordDigest(record),
    (index) => history.at(index),
  );
  for (const record of history) replay.append(record);
  return replay.consumed;
}

export function createAcquisitionReplay(
  recordDigest: (record: MixedRecord) => string,
  readAt: (position: number) => MixedRecord | undefined,
) {
  const consumed = new Set<string>(),
    events = new Map<string, number>(),
    positionsByKind = new Map<MixedRecord["kind"], number[]>(),
    intents = new Map<string, NativeIntent>(),
    logical = new Map<string, string>();
  type ClaimReference = {
    bound: string;
    metadata: string | null;
    parent: string;
    attempt: string;
    directory: boolean;
    strict: boolean;
  };
  const claims = new Map<string, ClaimReference>(),
    physicalClaims = new Map<string, string>(),
    epochs = new Map<string, { hash: string; attemptId: string }>(),
    settledData = new Set<string>(),
    stages = new Map<string, NativeRecord>(),
    stageReady = new Set<string>(),
    parentReady = new Set<string>(),
    sealed = new Map<string, SealedEvidence>(),
    terminal = new Set<string>(),
    entryIntents = new Map<string, string>(),
    dataEntries = new Map<string, string>();
  let namespaceDigest: string | undefined;
  let nextPosition = 0;
  const entryKey = (scope: AttemptScope, id: string) =>
    `${scope.attemptId}:${id}`;
  const entryIntent = (
    index: Map<string, string>,
    scope: AttemptScope,
    id: string,
  ) => {
    const hash = index.get(entryKey(scope, id));
    return hash === undefined ? undefined : event(hash);
  };
  const operationKey = (attemptId: string, operationId: string, kind: string) =>
    `${attemptId}:${operationId}:${kind}`;
  function check(value: unknown, message: string): asserts value {
    if (!value) recover("journal-recovery-required", message);
  }
  function recordAt(position: number): MixedRecord {
    const value = readAt(position);
    check(value, "Native replay reference has no preceding ledger row.");
    return value;
  }
  function event(hash: string): MixedRecord | undefined {
    const position = events.get(hash);
    return position === undefined ? undefined : recordAt(position);
  }
  function rememberClaim(
    claim: StrictClaim | PayloadClaim,
    scope: AttemptScope,
    hash: string,
  ): void {
    const strict = "location" in claim;
    const location = strict ? claim.location : claim.primaryLocation;
    claims.set(claim.claimId, {
      bound: hash,
      metadata: null,
      parent: location.parentClaimId,
      attempt: scope.attemptId,
      directory: claim.object.kind === "directory",
      strict,
    });
  }
  function replayClaim(id: string): StrictClaim | PayloadClaim | undefined {
    const reference = claims.get(id);
    if (!reference) return undefined;
    const bound = event(reference.bound);
    const original =
      bound?.kind === "native-strict-claim-bound" ||
      bound?.kind === "payload-object-claimed"
        ? bound.claim
        : bound?.kind === "native-promotion-observed"
          ? bound.envelope
          : undefined;
    check(
      original?.claimId === id,
      "Native claim reference differs from its exact owner.",
    );
    if (reference.metadata === null) return original;
    const metadata = event(reference.metadata);
    check(
      metadata?.kind === "payload-metadata-durable" &&
        metadata.binding.claimId === id,
      "Native claim metadata reference differs from its exact owner.",
    );
    return { ...original, object: metadata.readback };
  }
  function* eventsOf(kind: MixedRecord["kind"]): IterableIterator<MixedRecord> {
    for (const position of positionsByKind.get(kind) ?? [])
      yield recordAt(position);
  }
  const same = (a: unknown, b: unknown) => digest(a) === digest(b);
  const scopeOf = (row: MixedRecord) =>
    row.schemaVersion === 2 && "scope" in row ? row.scope : undefined;
  const prior = (
    hash: string,
    kind: NativeRecord["kind"],
    record: NativeRecord,
  ): NativeRecord => {
    const row = event(hash);
    check(
      row?.schemaVersion === 2 && row.kind === kind,
      "Native acquisition reference has no exact preceding record kind.",
    );
    check(
      same(scopeOf(row), scopeOf(record)),
      "Native acquisition reference crosses an attempt or intent.",
    );
    return row;
  };
  const lineage = (id: string, scope: AttemptScope, recoveryId?: string) => {
    const visited = new Set<string>();
    let payloadAncestors = 0;
    let strictAncestors = 0;
    for (;;) {
      check(!visited.has(id), "Native claim ancestry is cyclic.");
      visited.add(id);
      const claim = claims.get(id);
      if (!claim) {
        const row = event(id);
        check(
          row?.kind === "namespace-claimed" &&
            (payloadAncestors === 0 || strictAncestors > 0),
          "Native ancestry does not reach the exact generated namespace claim.",
        );
        break;
      }
      if (claim.strict) strictAncestors++;
      else payloadAncestors++;
      check(
        strictAncestors <= 4 && payloadAncestors <= 257,
        "Native claim ancestry exceeds its payload or owner depth.",
      );
      check(
        !epochs.has(id) || recoveryId === id,
        "Native effect crosses an unsettled metadata ancestor.",
      );
      check(
        claim.attempt === scope.attemptId ||
          (claim.strict &&
            namespaceDigest &&
            (id === commonClaim(namespaceDigest, "native-sources") ||
              id === commonClaim(namespaceDigest, "native-sources/.staging"))),
        "Payload ancestry crosses attempts.",
      );
      if (claim.strict && strictAncestors === 1 && payloadAncestors > 0)
        check(
          id === envelopeClaimId(scope),
          "Payload ancestry reaches another strict envelope.",
        );
      const parent = claims.get(claim.parent);
      check(
        !parent || parent.directory,
        "Native claim parent is not a directory.",
      );
      id = claim.parent;
    }
  };
  const own = (blob: OwnedBlob, record: NativeRecord) => {
    const row = event(blob.claim.generatedClaimRecordDigest);
    check(
      row?.kind === "file-claimed",
      "Native evidence lacks its preceding generated physical file claim.",
    );
    const scope = scopeOf(record);
    check(
      scope &&
        validateAttemptScope(scope) &&
        row.requestId === `n${scope.intentDigest}` &&
        row.attemptId === `a${scope.attemptId}`,
      "Native evidence claim crosses its exact bridge scope.",
    );
    check(
      same(row.file.object, blob.claim.object) &&
        String(row.planned.byteLength) === blob.byteLength &&
        row.planned.byteSha256 === blob.sha256,
      "Native evidence identity or exact bytes differ from its generated claim.",
    );
    const parent = replayClaim(blob.claim.location.parentClaimId);
    check(
      parent &&
        parent.object.kind === "directory" &&
        same(row.file.location.parent, parent.object),
      "Native evidence generated claim has another physical parent.",
    );
    const receipt =
      record.kind === "native-receipt-claimed" ||
      record.kind === "native-receipt-settled";
    const finalName = Buffer.from(nativeReceiptName).toString("base64");
    if (receipt) {
      const destination = { parent: parent.object, rawNameBase64: finalName };
      const movedFrom = findIn(
        eventsOf("promotion-intent"),
        (item) =>
          item.kind === "promotion-intent" &&
          item.requestId === row.requestId &&
          item.attemptId === row.attemptId &&
          same(item.source, row.file) &&
          same(item.destination, destination),
      );
      const movedTo = findIn(
        eventsOf("promotion-observed"),
        (item) =>
          item.kind === "promotion-observed" &&
          item.requestId === row.requestId &&
          item.attemptId === row.attemptId &&
          same(item.object, row.file.object) &&
          same(item.from, row.file.location) &&
          same(item.to, destination),
      );
      const claimPosition = events.get(blob.claim.generatedClaimRecordDigest);
      const renamePosition = movedFrom && events.get(recordDigest(movedFrom));
      const observedPosition = movedTo && events.get(recordDigest(movedTo));
      check(
        blob.claim.location.rawNameBase64 === finalName &&
          nativeReceiptStagingNames.some(
            (name) =>
              row.file.location.rawNameBase64 ===
              Buffer.from(name).toString("base64"),
          ) &&
          claimPosition !== undefined &&
          renamePosition !== undefined &&
          observedPosition !== undefined &&
          claimPosition < renamePosition &&
          renamePosition < observedPosition,
        "Native receipt lacks its exact staged claim and physical relocation.",
      );
    } else
      check(
        row.file.location.rawNameBase64 === blob.claim.location.rawNameBase64,
        "Native evidence generated claim has another raw linkage.",
      );
    const effectDigest =
      "evidenceIntentDigest" in record
        ? record.evidenceIntentDigest
        : "receiptIntentDigest" in record
          ? record.receiptIntentDigest
          : undefined;
    const effectPosition =
      effectDigest === undefined ? undefined : events.get(effectDigest);
    const claimPosition = events.get(blob.claim.generatedClaimRecordDigest);
    check(
      effectPosition !== undefined &&
        claimPosition !== undefined &&
        effectPosition < claimPosition,
      "Native evidence physical creation precedes its exact effect intent.",
    );
    lineage(blob.claim.location.parentClaimId, scope);
  };
  function append(record: MixedRecord): void {
    const position = nextPosition++;
    const hash = recordDigest(record);
    function remember(): void {
      if (events.has(hash)) return;
      events.set(hash, position);
      const matching = positionsByKind.get(record.kind);
      if (matching) matching.push(position);
      else positionsByKind.set(record.kind, [position]);
    }
    if (record.kind === "namespace-claimed") namespaceDigest ??= hash;
    if (record.kind === "native-copy-intent") {
      check(
        !intents.has(record.scope.intentDigest),
        "Native copy intent is duplicated.",
      );
      const { bindingDigest, ...source } = record.source;
      check(
        bindingDigest === digest(source),
        "Native source binding digest differs from its complete input.",
      );
      const intentDigest = digest({
        requestId: record.scope.requestId,
        source: record.source,
        releaseDigest: record.releaseDigest,
        mechanismDigest: record.mechanismDigest,
        policy: record.policy,
        effects: record.effects,
      });
      check(
        record.scope.intentDigest === intentDigest &&
          record.scope.candidateId === `native-${intentDigest}`,
        "Native intent or candidate binding differs.",
      );
      check(
        record.mechanismDigest === mechanismDigest,
        "Native copy mechanism is unsupported.",
      );
      intents.set(intentDigest, record);
      consumed.add(hash);
      remember();
      return;
    }
    const scope = scopeOf(record),
      intent = scope ? intents.get(scope.intentDigest) : undefined;
    if (!intent) {
      remember();
      return;
    }
    check(
      record.schemaVersion === 2 &&
        acquisitionKinds.has(record.kind) &&
        scope &&
        validateAttemptScope(scope),
      "Native intent has an unsupported record family.",
    );
    check(
      same(scope, copyAttempt(intent.scope, scope.attemptNumber)),
      "Native operation scope is not the exact retained attempt.",
    );
    check(
      !terminal.has(scope.attemptId),
      "A retained or admitted attempt has further effects.",
    );
    check(
      "binding" in record,
      "Native operation has no immutable effect binding.",
    );
    const binding = record.binding;
    check(
      binding.operationId ===
        digest({
          scope,
          effect: binding.effect,
          location: binding.location,
          plannedEffectDigest: binding.plannedEffectDigest,
        }),
      "Native operation identifier differs from its immutable scope/effect/location binding.",
    );
    const key = operationKey(scope.attemptId, binding.operationId, record.kind);
    check(
      !logical.has(key),
      "Native operation record is duplicated or rebound.",
    );
    logical.set(key, hash);
    if (record.kind === "native-stage-reserved") {
      check(
        !stages.has(scope.attemptId) &&
          same(record.stage, binding.location) &&
          binding.claimId === record.envelopeClaimId,
        "Native stage reservation differs from its binding.",
      );
      if (scope.attemptNumber > 1)
        check(
          someIn(
            eventsOf("native-attempt-retained"),
            (r) =>
              r.kind === "native-attempt-retained" &&
              r.scope.intentDigest === scope.intentDigest &&
              r.scope.attemptNumber === scope.attemptNumber - 1,
          ),
          "Later native attempt lacks a retained predecessor.",
        );
      stages.set(scope.attemptId, record);
    } else {
      check(
        stages.has(scope.attemptId),
        "Native operation precedes its attempt reservation.",
      );
      if (
        record.kind !== "native-attempt-retained" &&
        record.kind !== "native-strict-claim-bound" &&
        record.kind !== "native-stage-parent-durable"
      )
        check(
          stageReady.has(scope.attemptId),
          "Native descendant effect precedes the stage parent barrier.",
        );
      switch (record.kind) {
        case "native-strict-claim-bound": {
          check(
            binding.claimId === record.claim.claimId &&
              same(binding.location, record.claim.location),
            "Strict native claim location differs.",
          );
          const row = event(record.claim.generatedClaimRecordDigest);
          check(
            row?.kind === "directory-claimed" &&
              same(row.directory.object, record.claim.object),
            "Strict native claim has no exact generated directory ownership.",
          );
          const parent = replayClaim(record.claim.location.parentClaimId);
          const namespace = event(record.claim.location.parentClaimId);
          const parentObject =
            parent?.object ??
            (namespace?.kind === "namespace-claimed"
              ? namespace.namespace.object
              : undefined);
          check(
            parentObject &&
              parentObject.kind === "directory" &&
              same(row.directory.location.parent, parentObject) &&
              row.directory.location.rawNameBase64 ===
                record.claim.location.rawNameBase64,
            "Strict native claim generated parent or raw linkage differs.",
          );
          check(
            namespaceDigest,
            "Native strict ancestry has no namespace root.",
          );
          const rootId = commonClaim(namespaceDigest, "native-sources");
          const stagingId = commonClaim(
            namespaceDigest,
            "native-sources/.staging",
          );
          const locations = new Map([
            [
              rootId,
              {
                parentClaimId: namespaceDigest,
                rawNameBase64: Buffer.from("native-sources").toString("base64"),
              },
            ],
            [
              stagingId,
              {
                parentClaimId: rootId,
                rawNameBase64: Buffer.from(".staging").toString("base64"),
              },
            ],
            [
              envelopeClaimId(scope),
              {
                parentClaimId: stagingId,
                rawNameBase64: Buffer.from(scope.attemptId).toString("base64"),
              },
            ],
            [
              evidenceClaimId(scope),
              {
                parentClaimId: envelopeClaimId(scope),
                rawNameBase64: Buffer.from("evidence").toString("base64"),
              },
            ],
          ]);
          check(
            same(locations.get(record.claim.claimId), record.claim.location),
            "Strict native directory is outside the fixed scope namespace.",
          );
          if (record.claim.claimId === evidenceClaimId(scope))
            check(
              stageReady.has(scope.attemptId),
              "Evidence directory precedes the stage parent barrier.",
            );
          lineage(record.claim.location.parentClaimId, scope);
          const known = replayClaim(record.claim.claimId);
          check(
            known ||
              (row.requestId === `n${scope.intentDigest}` &&
                row.attemptId === `a${scope.attemptId}`),
            "Strict native directory borrows an unrelated generated creation claim.",
          );
          check(
            !known || same(known, record.claim),
            "Strict native claim was rebound.",
          );
          rememberClaim(record.claim, scope, hash);
          break;
        }
        case "native-stage-parent-durable": {
          const reserved = prior(
            record.stageReservedDigest,
            "native-stage-reserved",
            record,
          );
          check(
            reserved.kind === "native-stage-reserved" &&
              claims.has(reserved.envelopeClaimId) &&
              record.parentClaimId === reserved.stage.parentClaimId,
            "Stage parent barrier is not correlated.",
          );
          lineage(reserved.envelopeClaimId, scope);
          stageReady.add(scope.attemptId);
          break;
        }
        case "payload-entry-intent": {
          const ordinal = Number(record.sourceEntryOrdinal);
          const parent = claims.get(binding.location.parentClaimId);
          const alias = record.creationKind === "hardlink-alias";
          check(
            Number.isInteger(ordinal) &&
              ordinal >= 0 &&
              ordinal < 1000000 &&
              record.entryId === digest({ scope, ordinal }) &&
              binding.effect === (alias ? "link-alias" : "create-entry") &&
              (alias || binding.claimId === payloadClaimId(scope, ordinal)) &&
              (ordinal === 0
                ? record.creationKind === "directory" &&
                  binding.location.parentClaimId === envelopeClaimId(scope) &&
                  binding.location.rawNameBase64 ===
                    Buffer.from("payload").toString("base64")
                : parent?.directory &&
                  !parent.strict &&
                  parent.attempt === scope.attemptId),
            "Payload entry is outside its exact scoped envelope or member lineage.",
          );
          lineage(binding.location.parentClaimId, scope);
          const entry = entryKey(scope, record.entryId);
          const claim = entryKey(scope, binding.claimId);
          if (!entryIntents.has(entry)) entryIntents.set(entry, hash);
          if (!dataEntries.has(claim)) dataEntries.set(claim, hash);
          break;
        }
        case "payload-object-claimed": {
          const entry = entryIntent(entryIntents, scope, record.entryId);
          check(
            entry?.kind === "payload-entry-intent" &&
              same(entry.binding, binding) &&
              entry.creationKind !== "hardlink-alias",
            "Payload claim lacks its exact entry creation intent.",
          );
          check(
            record.claim.claimId === binding.claimId &&
              same(record.claim.primaryLocation, binding.location),
            "Payload claim location differs.",
          );
          lineage(binding.location.parentClaimId, scope);
          const phys = physical(record.claim.object);
          check(
            !physicalClaims.has(phys) && !claims.has(record.claim.claimId),
            "One physical payload object has multiple full claims.",
          );
          physicalClaims.set(phys, record.claim.claimId);
          rememberClaim(record.claim, scope, hash);
          break;
        }
        case "payload-alias-claimed": {
          const leader = replayClaim(record.objectClaimId),
            entry = entryIntent(entryIntents, scope, record.entryId);
          check(
            entry?.kind === "payload-entry-intent" &&
              entry.creationKind === "hardlink-alias" &&
              same(entry.binding, binding) &&
              leader &&
              same(leader.object, record.object) &&
              claims.get(record.objectClaimId)?.metadata &&
              settledData.has(record.objectClaimId),
            "Alias lacks an exact complete owned leader and creation intent.",
          );
          lineage(record.objectClaimId, scope);
          lineage(binding.location.parentClaimId, scope);
          break;
        }
        case "payload-entry-parent-durable": {
          const entry = entryIntent(entryIntents, scope, record.entryId);
          check(
            entry?.kind === "payload-entry-intent" &&
              entry.binding.operationId === record.creationOperationId &&
              record.parentClaimId === entry.binding.location.parentClaimId,
            "Entry parent barrier is not correlated.",
          );
          lineage(record.parentClaimId, scope);
          parentReady.add(record.entryId);
          break;
        }
        case "payload-effect-intent": {
          lineage(binding.claimId, scope);
          const entry = entryIntent(dataEntries, scope, binding.claimId);
          check(
            entry?.kind === "payload-entry-intent" &&
              parentReady.has(entry.entryId) &&
              record.sourceBindingDigest === intent.source.bindingDigest,
            "Data intent lacks parent barrier or source binding.",
          );
          break;
        }
        case "payload-effect-durable": {
          const before = prior(
            record.effectIntentDigest,
            "payload-effect-intent",
            record,
          );
          check(
            before.kind === "payload-effect-intent" &&
              same(before.binding, binding) &&
              before.exactLength === record.byteLength &&
              before.dataSha256 === record.dataSha256,
            "Data result differs from its intent.",
          );
          lineage(binding.claimId, scope);
          settledData.add(binding.claimId);
          break;
        }
        case "payload-metadata-intent": {
          const claim = replayClaim(binding.claimId);
          check(
            claim &&
              same(claim.object, record.before) &&
              physical(record.before) === physical(record.after) &&
              record.sourceBindingDigest === intent.source.bindingDigest &&
              record.mechanismDigest === intent.mechanismDigest,
            "Metadata epoch before/final/source/mechanism binding differs.",
          );
          lineage(binding.claimId, scope);
          check(
            claim.object.kind !== "regular" || settledData.has(binding.claimId),
            "Metadata precedes complete data.",
          );
          check(
            !epochs.has(binding.claimId),
            "Metadata epoch overlaps an unsettled epoch.",
          );
          epochs.set(binding.claimId, { hash, attemptId: scope.attemptId });
          break;
        }
        case "payload-metadata-durable": {
          const before = prior(
            record.metadataIntentDigest,
            "payload-metadata-intent",
            record,
          );
          check(
            before.kind === "payload-metadata-intent" &&
              same(before.binding, binding) &&
              same(before.after, record.readback) &&
              before.representationDigest === record.representationDigest &&
              epochs.get(binding.claimId)?.hash === record.metadataIntentDigest,
            "Metadata final endpoint lacks its exact epoch.",
          );
          lineage(binding.claimId, scope, binding.claimId);
          let settled = false;
          for (const observation of readSetterObservations(
            record,
            intent.mechanismDigest,
          )) {
            check(
              !settled,
              "Native setter evidence follows the final object barrier.",
            );
            if (
              observation.operation === "object-sync" ||
              observation.operation === "recovered-object-sync"
            ) {
              check(
                observation.returnCode === 0 &&
                  (observation.operation === "object-sync" ||
                    observation.step === 0) &&
                  same(observation.observedIdentity, record.readback),
                "Native setter evidence lacks the exact final object barrier.",
              );
              settled = true;
            }
          }
          check(settled, "Native metadata evidence has no object barrier.");
          const claim = claims.get(binding.claimId);
          check(claim, "Metadata claim is absent.");
          claim.metadata = hash;
          epochs.delete(binding.claimId);
          break;
        }
        case "native-evidence-intent":
          lineage(binding.location.parentClaimId, scope);
          check(
            Number(record.chunkLength) > 0 &&
              Number(record.chunkLength) <= 1048576,
            "Evidence part exceeds 1 MiB.",
          );
          break;
        case "native-evidence-claimed":
        case "native-evidence-durable": {
          const before = prior(
            record.evidenceIntentDigest,
            "native-evidence-intent",
            record,
          );
          check(
            before.kind === "native-evidence-intent" &&
              same(before.binding, binding) &&
              record.blob.sha256 === before.chunkSha256 &&
              record.blob.byteLength === before.chunkLength &&
              record.blob.claim.claimId === binding.claimId &&
              same(record.blob.claim.location, binding.location),
            "Owned evidence does not match its exact part intent.",
          );
          own(record.blob, record);
          if (record.kind === "native-evidence-durable")
            check(
              record.readbackSha256 === record.blob.sha256 &&
                someIn(
                  eventsOf("native-evidence-claimed"),
                  (r) =>
                    r.kind === "native-evidence-claimed" &&
                    same(scopeOf(r), scope) &&
                    r.evidenceIntentDigest === record.evidenceIntentDigest &&
                    same(r.blob, record.blob),
                ),
              "Evidence durability precedes its physical ownership claim.",
            );
          break;
        }
        case "native-evidence-sealed": {
          const owned = findIn(
            eventsOf("native-evidence-durable"),
            (r) =>
              r.kind === "native-evidence-durable" &&
              same(scopeOf(r), scope) &&
              same(r.blob, record.sealed.index),
          );
          check(
            owned,
            "Sealed evidence index is not physically owned and durable.",
          );
          sealed.set(
            `${scope.attemptId}:${record.sealed.planned.evidenceId}`,
            record.sealed,
          );
          break;
        }
        case "native-preservation-durable": {
          check(
            !someIn(
              epochs.values(),
              (epoch) => epoch.attemptId === scope.attemptId,
            ),
            "Preservation crosses an unsettled epoch.",
          );
          for (const evidence of [
            record.sourceBefore,
            record.sourceAfter,
            record.destination,
            record.differences,
            record.claims,
          ])
            check(
              same(
                sealed.get(`${scope.attemptId}:${evidence.planned.evidenceId}`),
                evidence,
              ),
              "Preservation references unowned planned evidence.",
            );
          check(
            same(record.sourceBefore.planned, intent.source.manifest),
            "Preservation changed the original raw source-before evidence.",
          );
          break;
        }
        case "native-promotion-intent": {
          const before = prior(
              record.preservationRecordDigest,
              "native-preservation-durable",
              record,
            ),
            stage = stages.get(scope.attemptId);
          check(
            before.kind === "native-preservation-durable" &&
              stage?.kind === "native-stage-reserved" &&
              same(stage.stage, record.stage) &&
              same(stage.final, record.final) &&
              stage.envelopeClaimId === record.envelopeClaimId,
            "Promotion does not bind its stage and preservation.",
          );
          lineage(record.envelopeClaimId, scope);
          break;
        }
        case "native-promotion-observed": {
          const before = prior(
            record.promotionIntentDigest,
            "native-promotion-intent",
            record,
          );
          check(
            before.kind === "native-promotion-intent" &&
              record.envelope.claimId === before.envelopeClaimId &&
              same(record.envelope.location, before.final),
            "Promotion observation endpoint differs.",
          );
          const old = replayClaim(before.envelopeClaimId);
          check(
            old && same(old.object, record.envelope.object),
            "Promotion changed the envelope physical identity.",
          );
          const stageParent = replayClaim(before.stage.parentClaimId),
            finalParent = replayClaim(before.final.parentClaimId);
          check(
            stageParent && finalParent,
            "Promotion lacks complete strict parent ancestry.",
          );
          const generated = findIn(
            eventsOf("promotion-observed"),
            (r) =>
              r.kind === "promotion-observed" &&
              r.requestId === `n${scope.intentDigest}` &&
              r.attemptId === `a${scope.attemptId}` &&
              same(r.object, old.object) &&
              same(r.from, {
                parent: stageParent.object,
                rawNameBase64: before.stage.rawNameBase64,
              }) &&
              same(r.to, {
                parent: finalParent.object,
                rawNameBase64: before.final.rawNameBase64,
              }),
          );
          check(
            generated?.kind === "promotion-observed" &&
              someIn(
                eventsOf("promotion-intent"),
                (r) =>
                  r.kind === "promotion-intent" &&
                  r.requestId === generated.requestId &&
                  r.attemptId === generated.attemptId &&
                  same(r.source.object, old.object) &&
                  same(r.source.location, generated.from) &&
                  same(r.destination, generated.to),
              ),
            "Native promotion lacks its exact generated intent and observed relocation.",
          );
          rememberClaim(record.envelope, scope, hash);
          break;
        }
        case "native-promotion-parent-durable": {
          const before = prior(
            record.promotionIntentDigest,
            "native-promotion-intent",
            record,
          );
          check(
            before.kind === "native-promotion-intent" &&
              record.parentClaimId ===
                (record.side === "staging"
                  ? before.stage.parentClaimId
                  : before.final.parentClaimId) &&
              someIn(
                eventsOf("native-promotion-observed"),
                (r) =>
                  r.kind === "native-promotion-observed" &&
                  same(scopeOf(r), scope) &&
                  r.promotionIntentDigest === record.promotionIntentDigest,
              ),
            "Promotion parent barrier lacks its exact observed promotion.",
          );
          break;
        }
        case "native-receipt-intent": {
          const before = prior(
            record.promotionIntentDigest,
            "native-promotion-intent",
            record,
          );
          check(
            before.kind === "native-promotion-intent",
            "Receipt has no exact promotion.",
          );
          const promotion = findIn(
            eventsOf("native-promotion-observed"),
            (row) =>
              row.kind === "native-promotion-observed" &&
              same(scopeOf(row), scope) &&
              row.promotionIntentDigest === record.promotionIntentDigest,
          );
          const barrier = (hash: string, side: "staging" | "final") => {
            const row = prior(hash, "native-promotion-parent-durable", record);
            return (
              row.kind === "native-promotion-parent-durable" &&
              row.side === side &&
              row.promotionIntentDigest === record.promotionIntentDigest
            );
          };
          const preserved = prior(
            before.preservationRecordDigest,
            "native-preservation-durable",
            record,
          );
          check(
            record.body.promotionIntentDigest ===
              record.promotionIntentDigest &&
              barrier(record.body.stagingBarrierDigest, "staging") &&
              barrier(record.body.finalBarrierDigest, "final") &&
              promotion?.kind === "native-promotion-observed" &&
              same(promotion.envelope, record.body.envelope),
            "Receipt differs from the exact promotion observation or parent barriers.",
          );
          check(
            preserved.kind === "native-preservation-durable" &&
              same(record.body.sourceBefore, preserved.sourceBefore) &&
              same(record.body.sourceAfter, preserved.sourceAfter) &&
              same(record.body.destination, preserved.destination) &&
              same(record.body.differences, preserved.differences) &&
              same(record.body.claims, preserved.claims) &&
              record.body.preservation === preserved.result &&
              record.body.payloadRootClaimId === payloadClaimId(scope, 0) &&
              record.body.policy === intent.policy &&
              binding.plannedEffectDigest ===
                digest({
                  source: scope.intentDigest,
                  staging: nativeReceiptStagingNames,
                }) &&
              same(record.body.plan.planned, intent.plan) &&
              same(
                sealed.get(`${scope.attemptId}:${intent.plan.evidenceId}`),
                record.body.plan,
              ) &&
              same(record.body.scope, scope) &&
              same(record.body.source, intent.source) &&
              record.body.releaseDigest === intent.releaseDigest &&
              record.body.mechanismDigest === intent.mechanismDigest &&
              record.planned.sha256 === digest(record.body) &&
              Number(record.planned.byteLength) ===
                encodePublication(record.body).byteLength &&
              encodePublication(record.body).byteLength <= 65536,
            "Receipt body/source/release/bytes differ.",
          );
          break;
        }
        case "native-receipt-claimed":
        case "native-receipt-settled": {
          const before = prior(
            record.receiptIntentDigest,
            "native-receipt-intent",
            record,
          );
          check(
            before.kind === "native-receipt-intent" &&
              same(before.binding, binding) &&
              record.blob.claim.claimId === binding.claimId &&
              same(record.blob.claim.location, binding.location) &&
              record.blob.evidenceId === before.planned.evidenceId &&
              record.blob.sha256 === before.planned.sha256 &&
              record.blob.byteLength === before.planned.byteLength,
            "Receipt bytes or claim differ from intent.",
          );
          own(record.blob, record);
          if (record.kind === "native-receipt-settled")
            check(
              record.readbackSha256 === record.blob.sha256 &&
                someIn(
                  eventsOf("native-receipt-claimed"),
                  (r) =>
                    r.kind === "native-receipt-claimed" &&
                    same(scopeOf(r), scope) &&
                    r.receiptIntentDigest === record.receiptIntentDigest &&
                    same(r.blob, record.blob),
                ),
              "Receipt settlement lacks its owned physical claim.",
            );
          break;
        }
        case "native-source-admitted": {
          const before = prior(
            record.receiptSettledDigest,
            "native-receipt-settled",
            record,
          );
          check(
            before.kind === "native-receipt-settled" &&
              same(before.blob, record.receipt) &&
              !someIn(
                epochs.values(),
                (epoch) => epoch.attemptId === scope.attemptId,
              ),
            "Admission lacks its exact settled owned receipt.",
          );
          terminal.add(scope.attemptId);
          break;
        }
        case "native-attempt-retained": {
          const stage = stages.get(scope.attemptId);
          check(
            stage?.kind === "native-stage-reserved" &&
              binding.effect === "retain-attempt" &&
              same(binding.location, stage.stage) &&
              binding.claimId === stage.envelopeClaimId &&
              binding.plannedEffectDigest === digest({ retain: true }) &&
              !someIn(
                eventsOf("native-promotion-intent"),
                (row) =>
                  row.kind === "native-promotion-intent" &&
                  row.scope.attemptId === scope.attemptId,
              ),
            "Attempt retention lacks its exact pre-promotion stage.",
          );
          terminal.add(scope.attemptId);
          break;
        }
        default:
          recover(
            "journal-recovery-required",
            "Unsupported acquisition graph record.",
          );
      }
    }
    consumed.add(hash);
    remember();
  }
  return {
    append,
    consumed,
    hasOperation: (attemptId: string, operationId: string, kind: string) =>
      logical.has(operationKey(attemptId, operationId, kind)),
    operationDigest: (attemptId: string, operationId: string, kind: string) =>
      logical.get(operationKey(attemptId, operationId, kind)),
  };
}
