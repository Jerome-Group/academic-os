import { createHash } from "node:crypto";
import { digest, encodePublication, sha256 } from "./codec.js";
import { PublicationFailure } from "./failure.js";
import type {
  AcquisitionInspectResult,
  AcquisitionResult,
  AttemptScope,
  Binding,
  ClaimsFrame,
  CreateInput,
  InspectInput,
  MetadataDurable,
  NativeIntent,
  Record as NativeRecord,
  OwnedBlob,
  PayloadClaim,
  PlanOperation,
  Preservation,
  Receipt,
  RetryInput,
  SealedEvidence,
  SetterObservation,
  SourceBinding,
  StrictClaim,
} from "./generated/native-source-contract-1.js";
import {
  type CopyVolume,
  nextCopyAttempt,
  requireAcquisitionHeadroom,
  requireCopyVolume,
} from "./native-acquisition-headroom.js";
import type {
  DirectoryHandle,
  NativeResult,
  PayloadCapability,
  SourceReadCapability,
} from "./native-contract.js";
import { planned as plannedBytes } from "./native-policy-persistence.js";
import {
  compareRepresentation,
  provenanceDifference,
  relationFrames,
  requireContainedLinks,
  requireWholePhysicalGroups,
} from "./native-preservation.js";
import {
  encodeSetterObservations,
  readSetterObservations,
} from "./native-setter-evidence.js";
import { optionalEvidenceChunk } from "./native-source-capacity.js";
import {
  captureSourceAccessTimes,
  fact,
  frame,
  framedJson,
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
import {
  type AcquisitionPlan,
  createAcquisitionReplay,
  planAcquisition,
  planEvidence,
  reserveAcquisitionSuffix,
} from "./native-source-plan.js";
import { readInstalledSource } from "./native-source-policy.js";
import {
  admittedResult,
  inspectNative,
  nativeIntent,
  ownedAdmission,
  readSealed,
  readSealedManifest,
  readStrictDirectory,
  requireOwnedDestination,
  requireSealedRelation,
  sourceBeforeReplay,
} from "./native-source-reader.js";
import {
  envelopeClaimId,
  evidenceClaimId,
  mechanismDigest,
  nativeReceiptName,
  nativeReceiptStagingNames,
  payloadClaimId,
  sourceRowDigest,
} from "./native-source-scope.js";
import {
  type EnrolledAcquisitionOwner,
  enrolledAcquisitionOwner,
  type RuntimeContext,
  withPublicationOwner,
} from "./owner.js";
import {
  validateAcquisitionInspectResult,
  validateAcquisitionResult,
  validateNativeCreateInput,
  validateNativeInspectInput,
  validateNativeReceipt,
  validateNativeRetryInput,
} from "./schema.js";
import { type PublicationStore, sameObject } from "./store.js";

export interface NativeSourceService {
  create(input: CreateInput): Promise<AcquisitionResult>;
  retry(input: RetryInput): Promise<AcquisitionResult>;
  inspect(input: InspectInput): Promise<AcquisitionInspectResult>;
}
type Prepared = {
  intent: NativeIntent;
  attempt: AttemptScope;
  destinationVolume: CopyVolume | null;
  plan: AcquisitionPlan;
  source: SourceReadCapability;
  manifest: Manifest;
  allocation: PlanningAllocation;
};
function invalid() {
  return {
    kind: "refused" as const,
    code: "invalid-input" as const,
    evidence: ["Input does not match the strict native acquisition schema."],
  };
}
function pending(
  intent: NativeIntent,
  code:
    | "durability-unavailable"
    | "uncertain-effect"
    | "retained-orphan"
    | "attempts-exhausted",
  message: string,
): AcquisitionResult {
  return {
    kind: "recovery-required",
    code,
    pending: { family: "native-copy", scope: intent.scope },
    observations: [
      Array.from(message || "Retained native acquisition requires recovery.")
        .slice(0, 512)
        .join(""),
    ],
  };
}
function domain<T>(run: () => T): T | NativeSourceFailure["result"] {
  try {
    return run();
  } catch (error) {
    if (error instanceof NativeSourceFailure) return error.result;
    throw error;
  }
}
function sourceManifest(
  store: PublicationStore,
  source: SourceReadCapability | PayloadCapability,
  allocation: PlanningAllocation,
  purpose: "source-before" | "source-after" | "destination",
  retainedAccessTimes?: string,
): Manifest {
  const reader = new RepresentationReader(
      allocation,
      undefined,
      undefined,
      retainedAccessTimes,
    ),
    cursor = sourceValue(store.native.beginScanSync({ capability: source }));
  for (const bytes of scanWindows(store.native, cursor)) reader.push(bytes);
  return reader.finish(purpose);
}

function verifySourceManifest(
  store: PublicationStore,
  source: SourceReadCapability | PayloadCapability,
  manifest: Manifest,
  allocation: PlanningAllocation,
): void {
  const reader = new RepresentationReader(allocation, undefined, {
    manifest,
    match: "stable",
  });
  const cursor = sourceValue(
    store.native.beginScanSync({ capability: source }),
  );
  for (const bytes of scanWindows(store.native, cursor)) reader.push(bytes);
  reader.finishValidation(manifest.planned.purpose);
}
function historicalSource(
  store: PublicationStore,
  intent: NativeIntent,
  allocation: PlanningAllocation,
): Manifest | undefined {
  const record = store
    .mixedRecords()
    .findKind(
      "native-evidence-sealed",
      (row) =>
        row.scope.intentDigest === intent.scope.intentDigest &&
        row.sealed.planned.purpose === "source-before" &&
        digest(row.sealed.planned) === digest(intent.source.manifest),
    );
  return record?.kind === "native-evidence-sealed"
    ? readSealedManifest(store, record.sealed, allocation)
    : undefined;
}
function prepare(
  store: PublicationStore,
  releaseDigest: string,
  request: CreateInput | RetryInput,
  context: RuntimeContext,
  enrolled?: {
    registrationDigest: string;
    policyGenerationSha256: string;
    sourceRepresentationSeal?: string;
  },
): Prepared | AcquisitionResult {
  const retained = nativeIntent(store, { requestId: request.requestId }),
    allocation = new PlanningAllocation();
  const historical = retained
    ? historicalSource(store, retained, allocation)
    : undefined;
  const sourceKey =
    "sourceKey" in request ? request.sourceKey : retained?.source.sourceKey;
  if (!sourceKey)
    return {
      kind: "refused",
      code: "request-conflict",
      evidence: ["No immutable native acquisition request exists."],
    };
  let installed: ReturnType<typeof readInstalledSource>;
  try {
    installed = store.withReadHandles(() =>
      readInstalledSource(store, sourceKey, context.exclusionPaths),
    );
  } catch (error) {
    if (error instanceof PublicationFailure)
      refuseNative(
        error.result.kind === "refused" &&
          error.result.code === "unknown-candidate"
          ? "source-policy-unavailable"
          : "source-not-eligible",
        error.message,
      );
    throw error;
  }
  if (
    enrolled &&
    (installed.registration.sha256 !== enrolled.registrationDigest ||
      installed.generation.sha256 !== enrolled.policyGenerationSha256)
  )
    refuseNative(
      "source-not-eligible",
      "Selected enrolled source policy differs.",
    );
  const source = sourceValue(
    store.native.bindSourceSync({
      owner: store.anchor,
      policyIndex: installed.policyIndex,
    }),
  );
  store.onClose(() => store.native.closeSourceSync(source));
  const manifest =
      historical ??
      sourceManifest(
        store,
        source,
        allocation,
        "source-before",
        retained?.sourceAccessTimesBase64,
      ),
    root = manifest.entries[0];
  if (
    enrolled?.sourceRepresentationSeal &&
    enrolled.sourceRepresentationSeal !== sourceRepresentationSeal(manifest)
  )
    refuseNative(
      "source-not-eligible",
      "The enrolled native source representation differs.",
    );
  if (
    retained &&
    !historical &&
    digest(manifest.planned) !== digest(retained.source.manifest)
  )
    return pending(
      retained,
      "durability-unavailable",
      "The original unsealed source representation could not be reconstructed exactly.",
    );
  if (historical) verifySourceManifest(store, source, manifest, allocation);
  requireWholePhysicalGroups(manifest);
  requireContainedLinks(manifest);
  fact(root, "Complete source root is absent.");
  const base = {
    sourceKey,
    policyGenerationDigest: installed.generation.sha256,
    deploymentDigest: installed.registration.sha256,
    exclusionsDigest: installed.exclusionsDigest,
    ancestryDigest: installed.slot.snapshot.ancestryDigest,
    root: root.object,
    manifest: manifest.planned,
    observation: "two-pass-non-atomic-quiescence-required" as const,
    originalProvenance: "unknown" as const,
  };
  const binding: SourceBinding = { ...base, bindingDigest: digest(base) };
  if (
    "expectedBinding" in request &&
    request.expectedBinding !== null &&
    request.expectedBinding !== binding.bindingDigest
  )
    refuseNative(
      "request-conflict",
      "Expected source binding is stale; it grants no source authority.",
    );
  const intentDigest = digest({
    requestId: request.requestId,
    source: binding,
    releaseDigest,
    mechanismDigest,
    policy: "darwin-native-provenance-accounted/1",
    effects: "private-native-source-acquisition/1",
  });
  const scope = {
    requestId: request.requestId,
    intentDigest,
    candidateId: `native-${intentDigest}`,
  };
  const sourceAccessTimesBase64 = retained
    ? retained.sourceAccessTimesBase64
    : captureSourceAccessTimes(manifest, allocation);
  const plan = planAcquisition({
    scope,
    manifest,
    namespace: digest(store.namespaceClaim),
    allocation,
    availableReplayBytes: store.availableAcquisitionReplay(),
    ...(sourceAccessTimesBase64 === undefined
      ? {}
      : { sourceAccessTimesWidth: sourceAccessTimesBase64.length }),
    ...(retained
      ? { retainedEventCount: Number(retained.reservation.eventCount) }
      : {}),
  });
  const planned = planEvidence(plan);
  fact(
    Number(planned.byteLength) <= (plan.limits.get("operation-plan") ?? 0),
    "Actual framed operation plan exceeds its complete bound.",
  );
  const intent: NativeIntent = {
    schemaVersion: 2,
    kind: "native-copy-intent",
    scope,
    source: binding,
    ...(sourceAccessTimesBase64 === undefined
      ? {}
      : { sourceAccessTimesBase64 }),
    plan: planned,
    reservation: plan.capacity.reservation,
    releaseDigest,
    mechanismDigest,
    policy: "darwin-native-provenance-accounted/1",
    effects: "private-native-source-acquisition/1",
  };
  if (retained && digest(retained) !== digest(intent))
    refuseNative(
      "request-conflict",
      "Native request source, policy, release, mechanism or complete effect plan changed.",
    );
  verifySourceManifest(store, source, manifest, allocation);
  const ledgerBytes = reserveAcquisitionSuffix(store, intent, plan);
  const attempt = nextCopyAttempt(store, intent.scope);
  const destinationVolume =
    attempt.attemptNumber <= intent.reservation.maximumAttempts
      ? requireAcquisitionHeadroom({
          store,
          plan,
          intent,
          attempt,
          ledgerBytes,
        })
      : null;
  return {
    intent,
    attempt,
    destinationVolume,
    plan,
    source,
    manifest,
    allocation,
  };
}
function sourceRepresentationSeal(manifest: Manifest): string {
  const representation = createHash("sha256");
  for (const entry of manifest.entries)
    representation
      .update(encodePublication({ ...entry, atimeNs: "0" }))
      .update("\n");
  return representation.digest("hex");
}

export function previewNativeSource(
  store: PublicationStore,
  releaseDigest: string,
  request: CreateInput,
  enrolled: { registrationDigest: string; policyGenerationSha256: string },
) {
  if (!validateNativeCreateInput(request)) return invalid();
  return domain(() => {
    const planned = prepare(
      store,
      releaseDigest,
      request,
      { exclusionPaths: [] },
      enrolled,
    );
    if (!("intent" in planned)) return planned;
    return {
      kind: "enrolled-native-source-planned" as const,
      source: planned.intent.source,
      entries: planned.manifest.entries.length,
      sourceRepresentationSeal: sourceRepresentationSeal(planned.manifest),
      reservation: planned.intent.reservation,
      releaseSha256: releaseDigest,
    };
  });
}

export function createNativeSourceService(
  context: RuntimeContext = { exclusionPaths: [] },
  enrolled?: EnrolledAcquisitionOwner,
): NativeSourceService {
  const owner = enrolled
    ? enrolledAcquisitionOwner(enrolled)
    : withPublicationOwner;
  async function acquire(
    request: CreateInput | RetryInput,
  ): Promise<AcquisitionResult> {
    let prepared: Prepared | undefined,
      resultBeforeSync: AcquisitionResult | undefined;
    const result = await owner<AcquisitionResult>({
      mutate: true,
      family: "native-copy",
      requestId: request.requestId,
      context,
      completed(store) {
        return domain(() => {
          const intent = nativeIntent(store, { requestId: request.requestId });
          if (!intent) return undefined;
          if (
            "sourceKey" in request &&
            request.sourceKey !== intent.source.sourceKey
          )
            refuseNative(
              "request-conflict",
              "Completed request names another immutable source slot.",
            );
          if (
            "expectedBinding" in request &&
            request.expectedBinding !== null &&
            request.expectedBinding !== intent.source.bindingDigest
          )
            refuseNative(
              "request-conflict",
              "Expected binding differs from the original immutable request.",
            );
          const owned = ownedAdmission(store, intent);
          return owned ? admittedResult(owned, true) : undefined;
        });
      },
      validateBeforeSync(store, releaseDigest) {
        const value = domain(() =>
          prepare(store, releaseDigest, request, context, enrolled),
        );
        if ("intent" in value) prepared = value;
        else {
          resultBeforeSync = value;
          return false;
        }
      },
      run(store, releaseDigest) {
        return domain(() => {
          if (resultBeforeSync) return resultBeforeSync;
          const value =
            prepared ??
            prepare(store, releaseDigest, request, context, enrolled);
          if (!("intent" in value)) return value;
          return writeAcquisition(store, value);
        });
      },
    });
    const report = validateAcquisitionResult(result)
      ? result
      : { kind: "owner-failure" as const, failure: result };
    fact(
      validateAcquisitionResult(report),
      "Acquisition result is outside its strict forward union.",
    );
    return report;
  }
  return {
    async create(input) {
      if (!validateNativeCreateInput(input)) return invalid();
      return acquire(input);
    },
    async retry(input) {
      if (!validateNativeRetryInput(input)) return invalid();
      return acquire(input);
    },
    async inspect(input) {
      if (!validateNativeInspectInput(input)) return invalid();
      const result = await owner<AcquisitionInspectResult>({
        mutate: false,
        ...(enrolled && input.kind === "request"
          ? { requestId: input.requestId }
          : {}),
        context,
        run: (store) =>
          inspectNative(
            store,
            input.kind === "request"
              ? { requestId: input.requestId }
              : { candidateId: input.candidateId },
          ),
      });
      const report = validateAcquisitionInspectResult(result)
        ? result
        : { kind: "owner-failure" as const, failure: result };
      fact(
        validateAcquisitionInspectResult(report),
        "Native inspection result is outside its strict forward union.",
      );
      return report;
    },
  };
}

class RetainedNativeAttempt extends Error {
  constructor(
    readonly binding: Binding,
    readonly nativeOperation: string,
    readonly reason:
      | "creation-without-claim"
      | "identity-not-at-transition-endpoint" = "creation-without-claim",
  ) {
    super(
      reason === "creation-without-claim"
        ? "A native attempt object exists without its durable ownership claim."
        : "The pending metadata operation has no verified transition endpoint.",
    );
  }
}

class AcquisitionWriter {
  readonly scope: AttemptScope;
  private active: PlanOperation | undefined;
  readonly bridge: { requestId: string; attemptId: string };
  private readonly caps = new Map<number, PayloadCapability>();
  private readonly setterRecords = new Map<string, string>();
  private readonly claims = new Map<number, PayloadClaim>();
  private readonly metadataDigests = new Map<string, string>();
  private readonly replay: ReturnType<typeof createAcquisitionReplay>;
  private readonly optionalDebits = new Map<
    string,
    { attemptId: string; purpose: string }
  >();
  private replayedRows = 0;
  private readonly attemptPlan:
    | ReturnType<AcquisitionPlan["operations"]["forAttempt"]>
    | undefined;
  constructor(
    readonly store: PublicationStore,
    readonly prepared: Prepared,
  ) {
    const history = store.mixedRecords();
    this.replay = createAcquisitionReplay(
      (record) => store.recordDigest(record),
      (position) => history.at(position),
    );
    this.scope = prepared.attempt;
    if (this.scope.attemptNumber <= prepared.intent.reservation.maximumAttempts)
      this.attemptPlan = prepared.plan.operations.forAttempt(
        this.scope.attemptNumber,
      );
    this.bridge = {
      requestId: `n${this.scope.intentDigest}`,
      attemptId: `a${this.scope.attemptId}`,
    };
    for (const row of history.ofKind("native-evidence-intent")) {
      if (row.scope.intentDigest !== this.scope.intentDigest) continue;
      const name = Buffer.from(
        row.binding.location.rawNameBase64,
        "base64",
      ).toString("utf8");
      const purpose = optionalEvidenceChunk(prepared.plan.escrow.layout, name);
      if (purpose) {
        fact(
          row.planned.purpose === purpose,
          "Retained optional slot has another evidence purpose.",
        );
        this.optionalDebits.set(row.binding.operationId, {
          attemptId: row.scope.attemptId,
          purpose,
        });
      }
    }
    this.requireOptionalCapacity(0);
  }
  operation(
    effect: Binding["effect"],
    selector: { ordinal?: number; name?: string } = {},
  ): PlanOperation {
    fact(this.attemptPlan, "Native request has no remaining attempt.");
    return this.attemptPlan.operation(effect, selector);
  }
  run<T>(operation: PlanOperation, action: () => T): T {
    fact(
      this.prepared.plan.operations.accepts(operation) &&
        operation.scope.attemptId === this.scope.attemptId,
      "Native operation lacks its exact plan witness.",
    );
    const prior = this.active;
    this.active = operation;
    try {
      this.refreshReplay();
      for (const predecessor of operation.predecessors)
        fact(
          this.replay.hasOperation(
            this.scope.attemptId,
            predecessor.operationId,
            predecessor.recordKind,
          ),
          "Native effect precedes its exact finite DAG prerequisite.",
        );
      this.store.mutating();
      return action();
    } finally {
      this.active = prior;
    }
  }
  private refreshReplay(): void {
    const history = this.store.mixedRecords();
    while (this.replayedRows < history.length) {
      const record = history.at(this.replayedRows);
      fact(record, "Acquisition replay lost a retained ledger row.");
      this.replay.append(record);
      this.replayedRows++;
    }
  }
  private prior<K extends NativeRecord["kind"]>(
    operation: PlanOperation,
    kind: K,
  ): Extract<NativeRecord, { kind: K }> | undefined {
    this.refreshReplay();
    const hash = this.replay.operationDigest(
      this.scope.attemptId,
      operation.binding.operationId,
      kind,
    );
    if (!hash) return undefined;
    const row = this.store.recordByDigest(hash);
    fact(row?.kind === kind, "Retained native operation lost its exact row.");
    return row as Extract<NativeRecord, { kind: K }>;
  }
  private createdMember<T>(op: PlanOperation, result: NativeResult<T>): T {
    if (result.kind === "native-failure" && result.code === "exists")
      throw new RetainedNativeAttempt(op.binding, result.operation);
    return sourceValue(result);
  }
  private attemptCreation<T>(op: PlanOperation, action: () => T): T {
    try {
      return action();
    } catch (error) {
      if (
        error instanceof PublicationFailure &&
        error.result.kind === "recovery-required" &&
        error.result.code === "uncertain-claim"
      )
        throw new RetainedNativeAttempt(op.binding, op.binding.effect);
      throw error;
    }
  }
  private requireOptionalCapacity(count: number): void {
    if (count > this.prepared.plan.escrow.poolChunks - this.optionalDebits.size)
      refuseNative(
        "capacity-exhausted",
        "Native optional evidence exceeds the shared attempt allowance.",
      );
  }
  retainAttempt(failure: RetainedNativeAttempt): void {
    this.refreshReplay();
    fact(this.attemptPlan, "Native retention has no exact attempt plan.");
    const pending = createHash("sha256").update("[");
    let delimited = false;
    let failurePending = false;
    for (const operation of this.attemptPlan.rows()) {
      const last = operation.permittedRecords.at(-1);
      if (
        !last ||
        this.replay.hasOperation(
          this.scope.attemptId,
          operation.binding.operationId,
          last,
        )
      )
        continue;
      if (delimited) pending.update(",");
      pending.update(encodePublication(operation.binding.operationId));
      delimited = true;
      if (operation.binding.operationId === failure.binding.operationId)
        failurePending = true;
    }
    fact(
      failurePending,
      "Retained native attempt has no matching pending operation.",
    );
    for (const capability of new Set(this.caps.values()))
      sourceValue(this.store.native.closePayloadSync(capability));
    const op = this.operation("retain-attempt");
    this.append(op, {
      schemaVersion: 2,
      kind: "native-attempt-retained",
      scope: this.scope,
      binding: op.binding,
      reason: failure.reason,
      pendingOperationsDigest: pending.update("]").digest("hex"),
      observationDigest: digest({
        operation: failure.binding,
        nativeOperation: failure.nativeOperation,
        outcome: failure.reason,
      }),
      processDrained: true,
    });
  }
  append<T extends NativeRecord>(op: PlanOperation, row: T): T {
    fact(
      "scope" in row &&
        digest(row.scope) === digest(this.scope) &&
        "binding" in row,
      "Native record is outside its exact writer scope.",
    );
    fact(
      this.prepared.plan.operations.accepts(op) &&
        digest(op.binding) === digest(row.binding) &&
        op.permittedRecords.some((kind) => kind === row.kind),
      "Native record differs from the immutable operation.",
    );
    return this.run(op, () => {
      if (this.store.recordPosition(row) >= 0) return row;
      this.replay.append(row);
      this.store.append(row);
      this.replayedRows++;
      return row;
    });
  }
  start(): void {
    this.store.beforeMutation(() => {
      fact(this.active, "Native syscall has no exact current operation.");
      fact(
        this.prepared.plan.operations.accepts(this.active),
        "Native syscall escaped its finite plan.",
      );
    });
  }
  strict(
    parent: DirectoryHandle,
    name: string,
    id: string,
  ): { handle: DirectoryHandle; claim: StrictClaim } {
    const op = this.operation("create-envelope", { name });
    return this.run(op, () => {
      const create = () =>
        this.store.directory(
          parent,
          name,
          this.bridge.requestId,
          this.bridge.attemptId,
        );
      const handle =
        name === this.scope.attemptId || name === "evidence"
          ? this.attemptCreation(op, create)
          : create();
      const physical = this.store.observation(handle).object;
      const row = this.store
        .records()
        .find(
          (r) =>
            r.kind === "directory-claimed" &&
            digest(r.directory.object) === digest(physical),
        );
      fact(
        row?.kind === "directory-claimed",
        "Strict directory lacks full generated ownership.",
      );
      const claim: StrictClaim = {
        claimId: id,
        generatedClaimRecordDigest: this.store.recordDigest(row),
        object: physical,
        location: op.binding.location,
      };
      this.append(op, {
        schemaVersion: 2,
        kind: "native-strict-claim-bound",
        scope: this.scope,
        binding: op.binding,
        claim,
      });
      return { handle, claim };
    });
  }
  part(
    parent: DirectoryHandle,
    bytes: Uint8Array,
    input: {
      purpose: string;
      kind: "chunk" | "page" | "index";
      ordinal: number;
      offset: number;
      planned: OwnedBlob["evidenceId"];
      descriptor: ReturnType<typeof plannedBytes>;
    },
  ): OwnedBlob {
    const name = `${input.purpose}-${input.kind}-${input.ordinal}`,
      op = this.operation("write-evidence", { name });
    return this.run(op, () => {
      const optional = optionalEvidenceChunk(
        this.prepared.plan.escrow.layout,
        name,
      );
      if (optional && !this.optionalDebits.has(op.binding.operationId))
        this.requireOptionalCapacity(1);
      fact(
        bytes.byteLength > 0 && bytes.byteLength <= nativeWindow,
        "Evidence part exceeds its reserved 1 MiB bound.",
      );
      const intent = this.append(op, {
        schemaVersion: 2,
        kind: "native-evidence-intent",
        scope: this.scope,
        binding: op.binding,
        planned: input.descriptor,
        ordinal: input.ordinal,
        offset: String(input.offset),
        chunkLength: String(bytes.byteLength),
        chunkSha256: sha256(bytes),
      });
      if (optional)
        this.optionalDebits.set(op.binding.operationId, {
          attemptId: this.scope.attemptId,
          purpose: optional,
        });
      const physical = this.attemptCreation(op, () =>
        this.store.withReadHandles(() =>
          this.store.write(parent, name, {
            ...this.bridge,
            path: `native-sources/${this.scope.candidateId}/evidence/${name}`,
            bytes,
          }),
        ),
      );
      const generated = this.store
        .records()
        .find(
          (r) =>
            r.kind === "file-claimed" &&
            digest(r.file.object) === digest(physical.object),
        );
      fact(
        generated?.kind === "file-claimed",
        "Evidence lacks its exact generated physical file claim.",
      );
      const blob: OwnedBlob = {
        kind: "owned-blob",
        evidenceId: input.planned,
        claim: {
          claimId: op.binding.claimId,
          generatedClaimRecordDigest: this.store.recordDigest(generated),
          object: physical.object,
          location: op.binding.location,
        },
        byteLength: String(bytes.byteLength),
        sha256: sha256(bytes),
      };
      this.append(op, {
        schemaVersion: 2,
        kind: "native-evidence-claimed",
        scope: this.scope,
        binding: op.binding,
        evidenceIntentDigest: digest(intent),
        blob,
      });
      this.append(op, {
        schemaVersion: 2,
        kind: "native-evidence-durable",
        scope: this.scope,
        binding: op.binding,
        evidenceIntentDigest: digest(intent),
        blob,
        readbackSha256: blob.sha256,
        fileBarrier: true,
        parentBarrier: true,
      });
      return blob;
    });
  }
  evidence(
    parent: DirectoryHandle,
    descriptor: ReturnType<typeof plannedBytes>,
    chunks: Iterable<Uint8Array>,
  ): SealedEvidence {
    const existing = this.store
      .mixedRecords()
      .findKind(
        "native-evidence-sealed",
        (r) =>
          r.scope.attemptId === this.scope.attemptId &&
          r.sealed.planned.purpose === descriptor.purpose,
      );
    if (existing) {
      fact(
        digest(existing.sealed.planned) === digest(descriptor),
        "An evidence stream changed after sealing.",
      );
      for (const bytes of readSealed(this.store, existing.sealed)) void bytes;
      return existing.sealed;
    }
    fact(
      Number(descriptor.byteLength) <=
        (this.prepared.plan.limits.get(descriptor.purpose) ?? 0),
      "Actual evidence exceeds its complete pre-intent bound.",
    );
    const slot = this.prepared.plan.escrow.layout.get(descriptor.purpose);
    if (
      slot &&
      (descriptor.purpose === "destination" || descriptor.purpose === "claims")
    ) {
      let alreadyDebited = 0;
      for (const row of this.optionalDebits.values())
        if (
          row.attemptId === this.scope.attemptId &&
          row.purpose === descriptor.purpose
        )
          alreadyDebited++;
      this.requireOptionalCapacity(
        Math.max(0, descriptor.chunkCount - slot.baseChunks - alreadyDebited),
      );
    }
    const parts: { ordinal: number; offset: string; blob: OwnedBlob }[] = [],
      hash = createHash("sha256");
    let buffer = Buffer.alloc(0),
      offset = 0,
      ordinal = 0;
    const emit = (bytes: Uint8Array) => {
      const blob = this.part(parent, bytes, {
        purpose: descriptor.purpose,
        kind: "chunk",
        ordinal,
        offset,
        planned: descriptor.evidenceId,
        descriptor,
      });
      parts.push({ ordinal, offset: String(offset), blob });
      offset += bytes.byteLength;
      ordinal++;
      hash.update(bytes);
    };
    for (const bytes of chunks) {
      let start = 0;
      while (start < bytes.byteLength) {
        const n = Math.min(
          nativeWindow - buffer.length,
          bytes.byteLength - start,
        );
        buffer = Buffer.concat([buffer, bytes.subarray(start, start + n)]);
        start += n;
        if (buffer.length === nativeWindow) {
          emit(buffer);
          buffer = Buffer.alloc(0);
        }
      }
    }
    if (buffer.length) emit(buffer);
    fact(
      String(offset) === descriptor.byteLength &&
        hash.digest("hex") === descriptor.sha256 &&
        ordinal === descriptor.chunkCount,
      "Actual evidence stream differs from its frozen plan.",
    );
    const pages: OwnedBlob[] = [];
    for (let page = 0; page < Math.ceil(parts.length / 512); page++) {
      const body = {
          schema: "native-chunk-page/1",
          evidenceId: descriptor.evidenceId,
          chunks: parts.slice(page * 512, (page + 1) * 512),
        },
        bytes = Buffer.concat([...framedJson(8, [body])]),
        planned = plannedBytes(bytes, "chunk-index", "native-chunk-index/1");
      pages.push(
        this.part(parent, bytes, {
          purpose: descriptor.purpose,
          kind: "page",
          ordinal: page,
          offset: 0,
          planned: planned.evidenceId,
          descriptor: planned,
        }),
      );
    }
    const body = {
        schema: "native-chunk-index/1",
        evidenceId: descriptor.evidenceId,
        chunkCount: parts.length,
        pages,
      },
      bytes = Buffer.concat([...framedJson(9, [body])]),
      planned = plannedBytes(bytes, "chunk-index", "native-chunk-index/1"),
      index = this.part(parent, bytes, {
        purpose: descriptor.purpose,
        kind: "index",
        ordinal: 0,
        offset: 0,
        planned: planned.evidenceId,
        descriptor: planned,
      }),
      sealed: SealedEvidence = { kind: "sealed", planned: descriptor, index };
    const op = this.operation("seal-evidence", {
      name: `${descriptor.purpose}-index-0`,
    });
    this.append(op, {
      schemaVersion: 2,
      kind: "native-evidence-sealed",
      scope: this.scope,
      binding: op.binding,
      sealed,
    });
    return sealed;
  }
  copy(
    envelope: DirectoryHandle,
    sourceBefore: SealedEvidence,
    evidence: { claimId: string; handle: DirectoryHandle },
  ): void {
    const replayEntry = sourceBeforeReplay(
      this.store,
      this.prepared.intent,
      this.scope,
      this.operation("seal-evidence", { name: "source-before-index-0" })
        .binding,
      sourceBefore,
      evidence,
      this.prepared.manifest,
      this.prepared.allocation,
    );
    const copyMember = (
      entry: Manifest["entries"][number],
      leader?: number,
    ) => {
      const parent =
        entry.parentOrdinal === null
          ? null
          : this.caps.get(entry.parentOrdinal);
      fact(
        entry.parentOrdinal === null || parent,
        "Payload parent capability is absent.",
      );
      const name =
          entry.rawNameBase64 ?? Buffer.from("payload").toString("base64"),
        raw = sourceValue(
          this.store.native.component(Buffer.from(name, "base64")),
        );
      const op = this.operation(
          leader === undefined ? "create-entry" : "link-alias",
          { ordinal: entry.ordinal },
        ),
        entryId = digest({ scope: this.scope, ordinal: entry.ordinal }),
        prior = this.prior(op, "payload-object-claimed");
      this.append(op, {
        schemaVersion: 2,
        kind: "payload-entry-intent",
        scope: this.scope,
        binding: op.binding,
        entryId,
        sourceEntryOrdinal: String(entry.ordinal),
        creationKind:
          leader === undefined ? entry.object.kind : "hardlink-alias",
        sourceRepresentationDigest: sourceRowDigest(entry),
      });
      let cap: PayloadCapability;
      if (leader !== undefined) {
        const leaderCap = this.caps.get(leader),
          claim = this.claims.get(leader);
        fact(
          leaderCap && claim && parent,
          "Hardlink alias leader or parent is absent.",
        );
        const alias = this.prior(op, "payload-alias-claimed");
        this.run(op, () => {
          if (alias?.kind === "payload-alias-claimed") {
            const verified = sourceValue(
              this.store.native.openPayloadSync({
                interval: this.store.mutating(),
                envelope,
                parent,
                name: raw,
                expected: claim.object,
                scope: this.scope.attemptId,
                writable: false,
              }),
            );
            sourceValue(this.store.native.closePayloadSync(verified));
            return;
          }
          this.createdMember(
            op,
            this.store.native.createAliasSync({
              leader: leaderCap,
              parent,
              name: raw,
            }),
          );
        });
        cap = leaderCap;
        this.append(
          op,
          alias ?? {
            schemaVersion: 2,
            kind: "payload-alias-claimed",
            scope: this.scope,
            binding: op.binding,
            entryId,
            objectClaimId: claim.claimId,
            object: claim.object,
          },
        );
        this.claims.set(entry.ordinal, claim);
      } else {
        const metadataOp = this.operation("metadata-epoch", {
          ordinal: entry.ordinal,
        });
        const metadata = this.prior(metadataOp, "payload-metadata-durable");
        const pendingEpoch = this.prior(metadataOp, "payload-metadata-intent");
        const writable =
          entry.object.kind === "regular" &&
          !this.prior(
            this.operation("copy-data", { ordinal: entry.ordinal }),
            "payload-effect-durable",
          );
        cap = this.run(op, () => {
          if (prior?.kind === "payload-object-claimed") {
            const expected =
              metadata?.kind === "payload-metadata-durable"
                ? metadata.readback
                : prior.claim.object;
            const opened = this.store.native.openPayloadSync({
              interval: this.store.mutating(),
              envelope,
              parent: parent ?? null,
              name: raw,
              expected,
              scope: this.scope.attemptId,
              writable,
            });
            if (opened.kind === "ok") return opened.value;
            if (pendingEpoch?.kind === "payload-metadata-intent" && !metadata) {
              const final = this.store.native.openPayloadSync({
                interval: this.store.mutating(),
                envelope,
                parent: parent ?? null,
                name: raw,
                expected: pendingEpoch.after,
                scope: this.scope.attemptId,
                writable,
              });
              if (final.kind === "ok") return final.value;
              const invalid = (code: string) =>
                code === "missing" || code === "identity-changed";
              if (invalid(opened.code) && invalid(final.code))
                throw new RetainedNativeAttempt(
                  metadataOp.binding,
                  final.operation,
                  "identity-not-at-transition-endpoint",
                );
              return sourceValue(final);
            }
            return sourceValue(opened);
          }
          return this.createdMember(
            op,
            this.store.native.createPayloadExclusiveSync({
              interval: this.store.mutating(),
              envelope,
              parent: parent ?? null,
              name: raw,
              kind: entry.object.kind,
              target: Buffer.from(entry.rawLinkTargetBase64, "base64"),
              scope: this.scope.attemptId,
            }),
          );
        });
        this.store.onClose(() => this.store.native.closePayloadSync(cap));
        const object = sourceValue(this.store.native.observePayloadSync(cap)),
          claim: PayloadClaim =
            prior?.kind === "payload-object-claimed"
              ? prior.claim
              : {
                  claimId: op.binding.claimId,
                  object,
                  primaryLocation: op.binding.location,
                };
        this.append(op, {
          schemaVersion: 2,
          kind: "payload-object-claimed",
          scope: this.scope,
          binding: op.binding,
          entryId,
          claim,
        });
        this.claims.set(entry.ordinal, { ...claim, object });
      }
      this.caps.set(entry.ordinal, cap);
      const parentOp = this.operation("entry-parent", {
        ordinal: entry.ordinal,
      });
      this.run(parentOp, () =>
        sourceValue(
          this.store.native.payloadBarrierSync(
            leader !== undefined && parent
              ? { payload: parent, side: "object" }
              : { payload: cap, side: "parent" },
          ),
        ),
      );
      this.append(parentOp, {
        schemaVersion: 2,
        kind: "payload-entry-parent-durable",
        scope: this.scope,
        binding: parentOp.binding,
        entryId,
        creationOperationId: op.binding.operationId,
        parentClaimId: op.binding.location.parentClaimId,
      });
      if (leader === undefined && entry.object.kind === "regular") {
        const dataOp = this.operation("copy-data", { ordinal: entry.ordinal }),
          effect = this.append(dataOp, {
            schemaVersion: 2,
            kind: "payload-effect-intent",
            scope: this.scope,
            binding: dataOp.binding,
            sourceEntryOrdinal: String(entry.ordinal),
            sourceBindingDigest: this.prepared.intent.source.bindingDigest,
            exactLength: entry.data.byteLength,
            dataSha256: entry.data.sha256,
          });
        const complete = this.prior(dataOp, "payload-effect-durable");
        fact(
          !complete || complete.effectIntentDigest === digest(effect),
          "Retained native data effect has another exact intent.",
        );
        if (!complete)
          this.run(dataOp, () =>
            sourceValue(
              this.store.native.copyDataSync({
                source: this.prepared.source,
                ordinal: entry.ordinal,
                payload: cap,
                length: Number(entry.data.byteLength),
                sha256: entry.data.sha256,
              }),
            ),
          );
        this.append(dataOp, {
          schemaVersion: 2,
          kind: "payload-effect-durable",
          scope: this.scope,
          binding: dataOp.binding,
          effectIntentDigest: digest(effect),
          byteLength: entry.data.byteLength,
          dataSha256: entry.data.sha256,
          readbackDigest: digest(entry.data),
        });
      }
    };
    const restoreMetadata = (entry: Manifest["entries"][number]) => {
      const cap = this.caps.get(entry.ordinal),
        claim = this.claims.get(entry.ordinal);
      fact(cap && claim, "Metadata target ownership is absent.");
      const op = this.operation("metadata-epoch", { ordinal: entry.ordinal }),
        retained = this.prior(op, "payload-metadata-intent"),
        before =
          retained?.kind === "payload-metadata-intent"
            ? retained.before
            : claim.object,
        after = { ...before, birthtimeNs: entry.object.birthtimeNs };
      const intent = this.append(op, {
        schemaVersion: 2,
        kind: "payload-metadata-intent",
        scope: this.scope,
        binding: op.binding,
        before,
        after,
        representationDigest: sourceRowDigest(entry),
        sourceBindingDigest: this.prepared.intent.source.bindingDigest,
        mechanismDigest,
      });
      const intentDigest = digest(intent);
      const prior = this.prior(op, "payload-metadata-durable");
      let durable: MetadataDurable;
      if (prior?.kind === "payload-metadata-durable") {
        fact(
          prior.metadataIntentDigest === intentDigest &&
            digest(prior.readback) === digest(after),
          "Retained metadata settlement differs from its exact endpoint.",
        );
        this.run(op, () =>
          sourceValue(
            this.store.native.payloadBarrierSync({
              payload: cap,
              side: "object",
            }),
          ),
        );
        durable = prior;
      } else {
        const observations = this.run(op, () =>
          replayEntry(entry, (replay) => {
            const result = this.store.native.restoreMetadataEpochSync({
              source: this.prepared.source,
              ordinal: entry.ordinal,
              payload: cap,
              before,
              after,
              replay,
            });
            if (
              result.kind === "native-failure" &&
              result.code === "transition-endpoint-unverified"
            )
              throw new RetainedNativeAttempt(
                op.binding,
                result.operation,
                "identity-not-at-transition-endpoint",
              );
            return sourceValue(result);
          }),
        ).map((value, step) => ({ ...value, step, mechanismDigest }));
        durable = this.append(op, {
          schemaVersion: 2,
          kind: "payload-metadata-durable",
          scope: this.scope,
          binding: op.binding,
          metadataIntentDigest: intentDigest,
          readback: after,
          representationDigest: intent.representationDigest,
          setterObservations: encodeSetterObservations(
            observations,
            entry.attributes.length,
          ),
        });
      }
      this.metadataDigests.set(claim.claimId, intentDigest);
      this.setterRecords.set(claim.claimId, this.store.recordDigest(durable));
      claim.object = after;
    };
    fact(this.attemptPlan, "Native copy has no exact payload schedule.");
    for (const {
      effect,
      ordinal,
      leader,
    } of this.attemptPlan.payloadSchedule()) {
      const entry = this.prepared.manifest.entries[ordinal];
      fact(entry, "Native payload schedule has an unknown member.");
      if (effect === "metadata-epoch") restoreMetadata(entry);
      else copyMember(entry, effect === "link-alias" ? leader : undefined);
    }
  }
  *claimsFrames(): IterableIterator<ClaimsFrame> {
    for (const entry of this.prepared.manifest.entries) {
      const claim = this.claims.get(entry.ordinal);
      fact(claim, "Payload claim evidence is absent.");
      const epoch = this.metadataDigests.get(claim.claimId) ?? null;
      const isPrimary =
        claim.claimId === payloadClaimId(this.scope, entry.ordinal);
      if (!isPrimary)
        yield {
          schema: "native-claim-observation/1",
          scope: this.scope,
          claim,
          entryId: digest({ scope: this.scope, ordinal: entry.ordinal }),
          location:
            entry.parentOrdinal === null
              ? {
                  parentClaimId: envelopeClaimId(this.scope),
                  rawNameBase64: Buffer.from("payload").toString("base64"),
                }
              : {
                  parentClaimId: payloadClaimId(
                    this.scope,
                    entry.parentOrdinal,
                  ),
                  rawNameBase64: entry.rawNameBase64 ?? "",
                },
          epoch,
          setterObservation: null,
        };
      else
        for (const setterObservation of this.setterRows(entry.ordinal))
          yield {
            schema: "native-claim-observation/1",
            scope: this.scope,
            claim,
            entryId: digest({ scope: this.scope, ordinal: entry.ordinal }),
            location: claim.primaryLocation,
            epoch,
            setterObservation,
          };
    }
  }
  *setterRows(ordinal: number): IterableIterator<SetterObservation> {
    const claim = this.claims.get(ordinal);
    const recordDigest = claim && this.setterRecords.get(claim.claimId);
    if (!recordDigest) return;
    const record = this.store.recordByDigest(recordDigest);
    fact(
      record?.kind === "payload-metadata-durable",
      "Durable native metadata observations are absent.",
    );
    yield* readSetterObservations(record, mechanismDigest);
  }
  payloadRoot(): PayloadCapability {
    const root = this.caps.get(0);
    fact(root, "Missing owned payload root.");
    return root;
  }
  requireClaimedMembers(destination: Manifest): void {
    fact(
      destination.entries.length === this.claims.size,
      "Destination membership count differs from the durable claims.",
    );
    for (const member of destination.entries) {
      const claim = this.claims.get(member.ordinal);
      fact(
        claim && sameObject(member.object, claim.object),
        `Destination member ${member.ordinal} differs from its durable claim.`,
      );
    }
  }
}

function* historicalFrames(
  store: PublicationStore,
  source: SourceReadCapability,
  historical: Manifest,
  allocation: PlanningAllocation,
  observation?: { atimes: readonly string[]; seal: Manifest["seal"] },
): Generator<Uint8Array> {
  const cursor = sourceValue(
    store.native.beginScanSync({ capability: source }),
  );
  const queue: Uint8Array[] = [];
  let ordinal = 0;
  const reader = new RepresentationReader(
    allocation,
    (tag, index, body) => {
      if (tag === 1) {
        const row = historical.entries[ordinal];
        const atime = observation?.atimes[ordinal];
        ordinal++;

        fact(row, "Historical source membership is absent.");
        if (observation)
          fact(atime !== undefined, "Captured source access time is missing.");
        queue.push(
          frame(
            tag,
            index,
            encodePublication(
              atime === undefined ? row : { ...row, atimeNs: atime },
            ),
          ),
        );
      } else if (tag === 10)
        queue.push(
          frame(
            tag,
            index,
            encodePublication(observation?.seal ?? historical.seal),
          ),
        );
      else queue.push(frame(tag, index, body));
    },
    { manifest: historical, match: "stable" },
  );
  yield Buffer.from("AONR0001");
  for (const bytes of scanWindows(store.native, cursor)) {
    reader.push(bytes);
    while (queue.length) {
      const next = queue.shift();
      if (next) yield next;
    }
  }
  reader.finishValidation(historical.planned.purpose);
}
function writeAcquisition(
  store: PublicationStore,
  prepared: Prepared,
): AcquisitionResult {
  const { intent, destinationVolume, plan, source, manifest, allocation } =
    prepared;
  if (!nativeIntent(store, { requestId: intent.scope.requestId }))
    store.append(intent);
  const writer = new AcquisitionWriter(store, prepared);
  if (writer.scope.attemptNumber > 3)
    return pending(
      intent,
      "attempts-exhausted",
      "All three native attempts remain retained.",
    );
  writer.start();
  fact(
    destinationVolume,
    "Native acquisition has no scoped capacity observation.",
  );
  try {
    const reserve = writer.operation("reserve-stage"),
      scope = writer.scope,
      reserved = writer.append(reserve, {
        schemaVersion: 2,
        kind: "native-stage-reserved",
        scope,
        binding: reserve.binding,
        stage: reserve.binding.location,
        final: {
          parentClaimId: plan.roots.sources,
          rawNameBase64: Buffer.from(scope.candidateId).toString("base64"),
        },
        envelopeClaimId: envelopeClaimId(scope),
      });
    const sources = writer.strict(
      store.namespace,
      "native-sources",
      plan.roots.sources,
    );
    requireCopyVolume(store, sources.handle, destinationVolume);
    const staging = writer.strict(
      sources.handle,
      ".staging",
      plan.roots.staging,
    );
    requireCopyVolume(store, staging.handle, destinationVolume);
    const retainedEvidence = (purpose: string) =>
      store
        .mixedRecords()
        .findKind(
          "native-evidence-sealed",
          (record) =>
            record.scope.attemptId === scope.attemptId &&
            record.sealed.planned.purpose === purpose,
        )?.sealed;
    const preserved = store
      .mixedRecords()
      .findKind(
        "native-preservation-durable",
        (row) => row.scope.attemptId === scope.attemptId,
      );
    if (preserved?.kind === "native-preservation-durable") {
      const operationPlan = retainedEvidence("operation-plan");
      fact(
        operationPlan && digest(operationPlan.planned) === digest(intent.plan),
        "Pending promotion plan differs from its immutable intent.",
      );
      return allocation.scoped(() => {
        const destination = readSealedManifest(
          store,
          preserved.destination,
          allocation,
        );
        store.withReadHandles(() => {
          const envelope = readStrictDirectory(store, reserved.envelopeClaimId);
          requireCopyVolume(store, envelope.handle, destinationVolume);
          requireOwnedDestination(
            store,
            envelope.handle,
            destination,
            allocation,
          );
          for (const sealed of [
            preserved.sourceBefore,
            preserved.sourceAfter,
            preserved.claims,
            preserved.differences,
            operationPlan,
          ])
            for (const bytes of readSealed(store, sealed)) void bytes;
          requireSealedRelation(store, preserved, manifest, destination);
        });
        return settleAcquisition(
          writer,
          reserved,
          staging.handle,
          sources.handle,
          preserved,
          operationPlan,
          destination,
        );
      });
    }
    const envelope = writer.strict(
      staging.handle,
      scope.attemptId,
      envelopeClaimId(scope),
    );
    requireCopyVolume(store, envelope.handle, destinationVolume);
    const barrier = writer.operation("entry-parent");
    writer.run(barrier, () => store.syncDirectory(staging.handle));
    writer.append(barrier, {
      schemaVersion: 2,
      kind: "native-stage-parent-durable",
      scope,
      binding: barrier.binding,
      stageReservedDigest: digest(reserved),
      parentClaimId: plan.roots.staging,
    });
    const evidence = writer.strict(
      envelope.handle,
      "evidence",
      evidenceClaimId(scope),
    );
    requireCopyVolume(store, evidence.handle, destinationVolume);
    const sourceBefore = writer.evidence(
      evidence.handle,
      manifest.planned,
      allocation.stream(() =>
        historicalFrames(store, source, manifest, allocation),
      ),
    );
    const operationPlan = writer.evidence(
      evidence.handle,
      intent.plan,
      framedJson(4, plan.operations),
    );
    writer.copy(envelope.handle, sourceBefore, {
      claimId: evidenceClaimId(scope),
      handle: evidence.handle,
    });
    const sourceAfter = allocation.scoped(() => {
      const retained = retainedEvidence("source-after");
      if (retained) {
        const observed = readSealedManifest(store, retained, allocation);
        verifySourceManifest(store, source, observed, allocation);
        return retained;
      }
      const atimes: string[] = [];
      const reader = new RepresentationReader(allocation, undefined, {
        manifest,
        match: "stable",
        onMember(entry) {
          allocation.add(256 + 2 * entry.atimeNs.length);
          atimes.push(entry.atimeNs);
        },
      });
      const cursor = sourceValue(
        store.native.beginScanSync({ capability: source }),
      );
      for (const bytes of scanWindows(store.native, cursor)) reader.push(bytes);
      const current = reader.finishValidation("source-after");
      return writer.evidence(
        evidence.handle,
        current.planned,
        allocation.stream(() =>
          historicalFrames(store, source, manifest, allocation, {
            atimes,
            seal: current.seal,
          }),
        ),
      );
    });
    const retainedDestination = retainedEvidence("destination");
    const payload = writer.payloadRoot();
    const destinationManifest = retainedDestination
      ? readSealedManifest(store, retainedDestination, allocation)
      : sourceManifest(store, payload, allocation, "destination");
    if (retainedDestination)
      verifySourceManifest(store, payload, destinationManifest, allocation);
    writer.requireClaimedMembers(destinationManifest);
    const comparison = compareRepresentation(manifest, destinationManifest);
    const destination =
      retainedDestination ??
      writer.evidence(
        evidence.handle,
        destinationManifest.planned,
        allocation.stream(() =>
          payloadFrames(store, payload, destinationManifest, allocation),
        ),
      );
    function* differencesRows() {
      for (const ordinal of comparison.differenceOrdinals)
        yield provenanceDifference({
          source: manifest,
          destination: destinationManifest,
          ordinal,
          scope,
          setters: writer.setterRows(ordinal),
          mechanismDigest,
        });
    }
    const differencesBytes = () => framedJson(7, differencesRows()),
      differences = writer.evidence(
        evidence.handle,
        plannedStream(
          differencesBytes(),
          "differences",
          "native-differences/1",
        ),
        differencesBytes(),
      );
    const claimsBytes = () => framedJson(6, writer.claimsFrames()),
      claims = writer.evidence(
        evidence.handle,
        plannedStream(claimsBytes(), "claims", "native-claims/1"),
        claimsBytes(),
      );
    const relationBytes = () =>
      relationFrames(scope, manifest, destinationManifest, comparison);
    writer.evidence(
      evidence.handle,
      plannedStream(relationBytes(), "relation", "native-relation/1"),
      relationBytes(),
    );
    const preservationOp = writer.operation("preservation"),
      preservation = writer.append(preservationOp, {
        schemaVersion: 2,
        kind: "native-preservation-durable",
        scope,
        binding: preservationOp.binding,
        sourceBefore,
        sourceAfter,
        destination,
        differences,
        claims,
        result: comparison.kind,
        comparisonDigest: digest(comparison),
      });
    return settleAcquisition(
      writer,
      reserved,
      staging.handle,
      sources.handle,
      preservation,
      operationPlan,
      destinationManifest,
    );
  } catch (error) {
    if (error instanceof RetainedNativeAttempt) {
      writer.retainAttempt(error);
      return pending(intent, "retained-orphan", error.message);
    }
    if (
      error instanceof NativeSourceFailure ||
      error instanceof PublicationFailure
    )
      return pending(intent, "uncertain-effect", error.message);
    throw error;
  }
}
function finishReceiptFile(
  writer: AcquisitionWriter,
  directory: DirectoryHandle,
  bytes: Uint8Array,
) {
  const { store, scope, bridge } = writer;
  const parent = store.observation(directory).object;
  const staged = store
    .records()
    .filter(
      (row) =>
        row.kind === "file-claimed" &&
        row.requestId === bridge.requestId &&
        row.attemptId === bridge.attemptId &&
        sameObject(row.file.location.parent, parent) &&
        nativeReceiptStagingNames.some(
          (name) =>
            row.file.location.rawNameBase64 ===
            Buffer.from(name).toString("base64"),
        ),
    );
  fact(staged.length <= 1, "Native receipt has multiple staged claims.");
  const claim = staged[0];
  const observed = (name: string) =>
    sourceValue(store.native.observeAt(directory, store.name(name)));
  const name =
    claim?.kind === "file-claimed"
      ? Buffer.from(claim.file.location.rawNameBase64, "base64").toString(
          "utf8",
        )
      : nativeReceiptStagingNames.find(
          (slot) => observed(slot).kind === "absent",
        );
  fact(name, "All three native receipt staging slots remain unclaimed.");
  const sha = sha256(bytes);
  if (claim?.kind === "file-claimed")
    fact(
      claim.planned.byteLength === bytes.byteLength &&
        claim.planned.byteSha256 === sha,
      "Staged native receipt bytes differ from the immutable intent.",
    );
  const original =
    claim?.kind === "file-claimed" && observed(name).kind === "absent"
      ? claim.file
      : store.write(directory, name, {
          ...bridge,
          path: `native-sources/${scope.candidateId}/${name}`,
          bytes,
        });
  const physical = store.promote({
    ...bridge,
    sourceParent: directory,
    sourceName: name,
    claim: original,
    destinationParent: directory,
    destinationName: nativeReceiptName,
  });
  store.readClaimed(directory, nativeReceiptName, physical, {
    byteLength: bytes.byteLength,
    byteSha256: sha,
  });
  const retained =
    claim ??
    store
      .records()
      .find(
        (row) =>
          row.kind === "file-claimed" &&
          sameObject(row.file.object, original.object),
      );
  fact(
    retained?.kind === "file-claimed",
    "Receipt lacks its generated physical claim.",
  );
  return { physical, claim: retained, sha };
}
function settleAcquisition(
  writer: AcquisitionWriter,
  reserved: Extract<NativeRecord, { kind: "native-stage-reserved" }>,
  staging: DirectoryHandle,
  sources: DirectoryHandle,
  preservation: Preservation,
  operationPlan: SealedEvidence,
  destination: Manifest,
): AcquisitionResult {
  const {
    store,
    scope,
    prepared: { intent, plan, allocation, destinationVolume },
  } = writer;
  fact(
    destinationVolume,
    "Native promotion has no scoped capacity observation.",
  );
  fact(
    digest(destination.planned) === digest(preservation.destination.planned),
    "Final destination readback must use the sealed representation.",
  );
  const bound = store
    .mixedRecords()
    .findKind(
      "native-strict-claim-bound",
      (row) =>
        row.scope.attemptId === scope.attemptId &&
        row.claim.claimId === reserved.envelopeClaimId,
    );
  fact(
    bound?.kind === "native-strict-claim-bound",
    "Native promotion lacks its strict stage claim.",
  );
  const envelope = bound.claim;
  const original = store
    .records()
    .find(
      (row) =>
        row.kind === "directory-claimed" &&
        store.recordDigest(row) === envelope.generatedClaimRecordDigest,
    );
  fact(
    original?.kind === "directory-claimed",
    "Native promotion lacks its original physical claim.",
  );
  const promotionOp = writer.operation("promotion"),
    promotion = writer.append(promotionOp, {
      schemaVersion: 2,
      kind: "native-promotion-intent",
      scope,
      binding: promotionOp.binding,
      envelopeClaimId: reserved.envelopeClaimId,
      stage: reserved.stage,
      final: reserved.final,
      preservationRecordDigest: digest(preservation),
    });
  const physical = writer.run(promotionOp, () =>
    store.promote({
      ...writer.bridge,
      sourceParent: staging,
      sourceName: scope.attemptId,
      claim: original.directory,
      destinationParent: sources,
      destinationName: scope.candidateId,
    }),
  );
  const finalEnvelope: StrictClaim = {
    ...envelope,
    object: physical.object,
    location: reserved.final,
  };
  writer.append(promotionOp, {
    schemaVersion: 2,
    kind: "native-promotion-observed",
    scope,
    binding: promotionOp.binding,
    promotionIntentDigest: digest(promotion),
    envelope: finalEnvelope,
  });
  const barriers = new Map<string, NativeRecord>();
  for (const side of ["staging", "final"] as const) {
    const op = writer.operation("promotion-parent", {
      name: side === "staging" ? scope.attemptId : scope.candidateId,
    });
    writer.run(op, () =>
      store.syncDirectory(side === "staging" ? staging : sources),
    );
    barriers.set(
      side,
      writer.append(op, {
        schemaVersion: 2,
        kind: "native-promotion-parent-durable",
        scope,
        binding: op.binding,
        promotionIntentDigest: digest(promotion),
        side,
        parentClaimId:
          side === "staging" ? plan.roots.staging : plan.roots.sources,
      }),
    );
  }
  const body: Receipt = {
    schema: "native-source-receipt/1",
    scope,
    source: intent.source,
    sourceBefore: preservation.sourceBefore,
    sourceAfter: preservation.sourceAfter,
    destination: preservation.destination,
    differences: preservation.differences,
    claims: preservation.claims,
    plan: operationPlan,
    envelope: finalEnvelope,
    payloadRootClaimId: payloadClaimId(scope, 0),
    policy: intent.policy,
    preservation: preservation.result,
    releaseDigest: intent.releaseDigest,
    mechanismDigest,
    promotionIntentDigest: digest(promotion),
    stagingBarrierDigest: digest(barriers.get("staging")),
    finalBarrierDigest: digest(barriers.get("final")),
    originalProvenance: "unknown",
    externalSource: "historical-not-current",
    readiness: "immutable-migration-source-only",
  };
  fact(
    validateNativeReceipt(body),
    "Native receipt exceeds its closed schema.",
  );
  const bytes = encodePublication(body);
  fact(bytes.byteLength <= 65536, "Receipt exceeds 64 KiB before its effects.");
  const op = writer.operation("receipt"),
    receiptIntent = writer.append(op, {
      schemaVersion: 2,
      kind: "native-receipt-intent",
      scope,
      binding: op.binding,
      promotionIntentDigest: digest(promotion),
      planned: plannedBytes(bytes, "receipt", "native-receipt/1"),
      body,
    });
  const receipt = writer.run(op, () => {
    const directory = store.openDirectory(sources, scope.candidateId, physical);
    requireCopyVolume(store, directory, destinationVolume);
    const {
      claim,
      physical: receiptPhysical,
      sha,
    } = finishReceiptFile(writer, directory, bytes);
    return {
      kind: "owned-blob" as const,
      evidenceId: receiptIntent.planned.evidenceId,
      claim: {
        claimId: op.binding.claimId,
        generatedClaimRecordDigest: store.recordDigest(claim),
        object: receiptPhysical.object,
        location: op.binding.location,
      },
      byteLength: String(bytes.byteLength),
      sha256: sha,
    };
  });
  writer.append(op, {
    schemaVersion: 2,
    kind: "native-receipt-claimed",
    scope,
    binding: op.binding,
    receiptIntentDigest: digest(receiptIntent),
    blob: receipt,
  });
  const settled = writer.append(op, {
    schemaVersion: 2,
    kind: "native-receipt-settled",
    scope,
    binding: op.binding,
    receiptIntentDigest: digest(receiptIntent),
    blob: receipt,
    readbackSha256: receipt.sha256,
    fileBarrier: true,
    parentBarrier: true,
  });
  store.withReadHandles(() => {
    const directory = store.openDirectory(sources, scope.candidateId, physical);
    requireOwnedDestination(store, directory, destination, allocation);
  });
  const admissionOp = writer.operation("admission"),
    admission = writer.append(admissionOp, {
      schemaVersion: 2,
      kind: "native-source-admitted",
      scope,
      binding: admissionOp.binding,
      receiptSettledDigest: digest(settled),
      receipt,
      readiness: "immutable-migration-source-only",
    });
  return admittedResult(admission, false);
}
function* payloadFrames(
  store: PublicationStore,
  payload: PayloadCapability,
  historical: Manifest,
  allocation: PlanningAllocation,
): Generator<Uint8Array> {
  const cursor = sourceValue(
      store.native.beginScanSync({ capability: payload }),
    ),
    queue: Uint8Array[] = [];
  let ordinal = 0;
  const reader = new RepresentationReader(
    allocation,
    (tag, index, body) => {
      if (tag === 1) {
        const row = historical.entries[ordinal++];
        fact(row, "Historical destination membership is absent.");
        queue.push(frame(tag, index, encodePublication(row)));
      } else if (tag === 10)
        queue.push(frame(tag, index, encodePublication(historical.seal)));
      else queue.push(frame(tag, index, body));
    },
    { manifest: historical, match: "stable" },
  );
  yield Buffer.from("AONR0001");
  for (const bytes of scanWindows(store.native, cursor)) {
    reader.push(bytes);
    while (queue.length) {
      const next = queue.shift();
      if (next) yield next;
    }
  }
  reader.finishValidation("destination");
}
