import { type KeyObject, verify } from "node:crypto";
import { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import { parseArtifactPlanPacket } from "../migration/native-artifact-plan/input.js";
import { collisionKey } from "../naming/unicode.js";
import { catalogDirectory, openCandidate } from "./candidate.js";
import {
  digest,
  encodePublication,
  equalBytes,
  sha256,
  thawBytes,
} from "./codec.js";
import { refuse } from "./failure.js";
import type {
  NamedPlacementBinding,
  NamedPlacementIntent,
  NamedPlacementReady,
  NamedPlacementSettled,
} from "./generated/native-named-placement-3.js";
import type {
  DirectoryClaim,
  FileClaim,
  Location,
  PhysicalClaim,
  PromotionIntent,
  PromotionObserved,
  StageClaim,
  StageReservation,
} from "./generated/publication-contract-1.js";
import { maximumEventBytes, maximumInputBytes } from "./limits.js";
import { parseBytes, validateNativeNamedPlacementRecord } from "./schema.js";
import {
  nativeValue,
  type PublicationStore,
  sameLocation,
  sameObject,
} from "./store.js";

export function readNamedPlacementRecord(bytes: Uint8Array) {
  if (bytes.byteLength > maximumEventBytes)
    throw new Error("Named placement record exceeds its encoded bound.");
  const record = parseBytes(bytes, validateNativeNamedPlacementRecord);
  if (!equalBytes(bytes, encodePublication(record)))
    throw new Error("Named placement record is not canonical.");
  return record;
}

export function verifyNamedPlacementApproval(input: {
  intent: NamedPlacementIntent;
  expected: NamedPlacementBinding;
  installedApprovalKey: KeyObject;
}): boolean {
  const { intent, expected, installedApprovalKey } = input;
  if (
    !validateNativeNamedPlacementRecord(intent) ||
    installedApprovalKey.type !== "public" ||
    installedApprovalKey.asymmetricKeyType !== "ed25519" ||
    expected.packet.byteLength < 1 ||
    expected.packet.byteLength > maximumInputBytes ||
    intent.packet.byteLength !== expected.packet.byteLength ||
    intent.packet.byteSha256 !== expected.packet.byteSha256 ||
    collisionKey(expected.destinationPath[0]) ===
      collisionKey("00 Module Admin")
  )
    return false;
  try {
    thawBytes(intent.packet);
  } catch {
    return false;
  }
  const binding = encodePublication(intent.binding);
  return (
    equalBytes(binding, encodePublication(expected)) &&
    sha256(installedApprovalKey.export({ type: "spki", format: "der" })) ===
      expected.authority.approvalKeySha256 &&
    verify(
      null,
      binding,
      installedApprovalKey,
      Buffer.from(intent.signatureBase64, "base64"),
    )
  );
}

export function readNamedPlacementOperation(intent: NamedPlacementIntent) {
  const bytes = thawBytes(intent.packet);
  const packet = parseArtifactPlanPacket(bytes);
  const binding = intent.binding;
  if (
    packet?.schemaVersion !== 2 ||
    binding.packet.byteLength !== bytes.byteLength ||
    binding.packet.byteSha256 !== intent.packet.byteSha256 ||
    packet.source.admissionSha256 !== binding.sourceAdmissionSha256 ||
    packet.source.receiptSha256 !== binding.sourceReceiptSha256 ||
    packet.source.preservationPolicySha256 !==
      binding.authority.preservationPolicySha256 ||
    packet.destination.headSha256 !== null
  )
    refuse(
      "evidence-mismatch",
      "Retained named placement packet differs from its binding.",
    );
  const plan = compileNativeArtifactPlan(bytes, {
    sourceSha256: digest(packet.source),
    destinationSha256: digest(packet.destination),
  });
  const operation =
    plan.outcome === "compiled"
      ? plan.plan.operations[binding.operationOrdinal]
      : undefined;
  if (
    plan.outcome !== "compiled" ||
    plan.planSha256 !== binding.planSha256 ||
    operation?.kind !== "copy-regular" ||
    digest(operation) !== binding.operationSha256 ||
    operation.destinationPath !== binding.destinationPath.join("/") ||
    operation.source.byteLength !== binding.body.byteLength ||
    operation.source.byteSha256 !== binding.body.byteSha256
  )
    refuse(
      "evidence-mismatch",
      "Retained named placement operation differs from its binding.",
    );
  return operation;
}

type Retained<Row> = Readonly<{ index: number; row: Row }>;

function ordered(records: readonly Retained<unknown>[]): boolean {
  return records.every(
    ({ index }, position) =>
      Number.isSafeInteger(index) &&
      index >= 0 &&
      (position === 0 || index > (records[position - 1]?.index ?? Infinity)),
  );
}

function location(parent: PhysicalClaim, name: string): Location {
  return {
    parent: parent.object,
    rawNameBase64: Buffer.from(name).toString("base64"),
  };
}

export type NamedPlacementStageClaims = {
  intent: Retained<NamedPlacementIntent>;
  reservation: Retained<StageReservation>;
  stage: Retained<StageClaim>;
  directory: Retained<DirectoryClaim>;
  file: Retained<FileClaim>;
  ready: Retained<NamedPlacementReady>;
  destinationRoot: PhysicalClaim;
  stagingRoot: PhysicalClaim;
};

function mismatch() {
  return { kind: "refused", code: "named-placement-history-mismatch" } as const;
}

export function matchNamedPlacementStageClaims(
  input: NamedPlacementStageClaims,
) {
  const {
    intent,
    reservation,
    stage,
    directory,
    file,
    ready,
    destinationRoot,
    stagingRoot,
  } = input;
  const binding = intent.row.binding;
  const [top, middle, leaf] = binding.destinationPath;
  const { attemptId, requestId } = reservation.row;
  const final = location(destinationRoot, top);
  const original = stage.row.stage;
  if (
    !ordered([intent, reservation, stage, directory, file, ready]) ||
    requestId !== binding.requestId ||
    reservation.row.purpose !== "named-placement" ||
    stage.row.purpose !== reservation.row.purpose ||
    [stage, directory, file].some(
      ({ row }) => row.requestId !== requestId || row.attemptId !== attemptId,
    ) ||
    ready.row.intentSha256 !== digest(intent.row) ||
    ready.row.stageReservationSha256 !== digest(reservation.row) ||
    ready.row.stageClaimSha256 !== digest(stage.row) ||
    ready.row.directoryClaimSha256 !== digest(directory.row) ||
    ready.row.fileClaimSha256 !== digest(file.row) ||
    destinationRoot.object.kind !== "directory" ||
    stagingRoot.object.kind !== "directory" ||
    digest(destinationRoot) !== binding.destinationRootClaimSha256 ||
    original.object.kind !== "directory" ||
    directory.row.directory.object.kind !== "directory" ||
    file.row.file.object.kind !== "regular" ||
    new Set([
      digest(destinationRoot.object),
      digest(stagingRoot.object),
      digest(original.object),
      digest(directory.row.directory.object),
      digest(file.row.file.object),
    ]).size !== 5 ||
    !sameLocation(
      reservation.row.stageLocation,
      location(stagingRoot, attemptId),
    ) ||
    !sameLocation(reservation.row.finalLocation, final) ||
    !sameLocation(original.location, reservation.row.stageLocation) ||
    !sameLocation(stage.row.finalLocation, final) ||
    !sameLocation(
      directory.row.directory.location,
      location(original, middle),
    ) ||
    !sameLocation(
      file.row.file.location,
      location(directory.row.directory, leaf),
    ) ||
    file.row.path !== binding.destinationPath.join("/") ||
    digest(file.row.planned) !== digest(binding.body)
  )
    return mismatch();

  return {
    kind: "matched-named-placement-stage",
    destinationAdmissionSha256: binding.destinationAdmissionSha256,
    destinationRoot,
    stagingRoot,
    path: binding.destinationPath,
    sourceMtimeNs: binding.sourceMtimeNs,
    stageName: attemptId,
    stage: original,
    root: { ...original, location: final },
    directory: directory.row.directory,
    file: file.row.file,
    planned: file.row.planned,
  } as const;
}

export function matchNamedPlacementRetainedClaims(
  input: NamedPlacementStageClaims & {
    promotion: Retained<PromotionIntent>;
    observed: Retained<PromotionObserved>;
    settled: Retained<NamedPlacementSettled>;
  },
) {
  const stage = matchNamedPlacementStageClaims(input);
  if (stage.kind === "refused") return stage;
  const { reservation, ready, promotion, observed, settled } = input;
  if (
    !ordered([ready, promotion, observed, settled]) ||
    [promotion, observed].some(
      ({ row }) =>
        row.requestId !== reservation.row.requestId ||
        row.attemptId !== stage.stageName,
    ) ||
    settled.row.readySha256 !== digest(ready.row) ||
    settled.row.promotionIntentSha256 !== digest(promotion.row) ||
    settled.row.promotionObservedSha256 !== digest(observed.row) ||
    digest(promotion.row.source) !== digest(stage.stage) ||
    !sameLocation(promotion.row.destination, stage.root.location) ||
    !sameObject(observed.row.object, stage.stage.object) ||
    !sameLocation(observed.row.from, stage.stage.location) ||
    !sameLocation(observed.row.to, stage.root.location)
  )
    return mismatch();
  return { ...stage, kind: "matched-named-placement-history" } as const;
}

export function recheckNamedPlacementFile(
  store: PublicationStore,
  history: Extract<
    ReturnType<typeof matchNamedPlacementRetainedClaims>,
    { kind: "matched-named-placement-history" }
  >,
) {
  return store.withReadHandles(() => {
    const admission = store.recordByDigest(history.destinationAdmissionSha256);
    if (
      admission?.kind !== "generated-candidate-admitted" ||
      digest(admission.root) !== digest(history.destinationRoot)
    )
      refuse("unowned-output", "Named placement candidate claim differs.");
    const candidate = openCandidate(store, admission.candidateId);
    const staging = catalogDirectory(store, "staging");
    if (
      !sameObject(
        store.observation(staging).object,
        history.stagingRoot.object,
      ) ||
      nativeValue(
        store.native.observeAt(staging, store.name(history.stageName)),
      ).kind !== "absent"
    )
      refuse("unowned-output", "Named placement former stage is not vacant.");
    const [top, middle, leaf] = history.path;
    const root = store.openDirectory(candidate.root, top, history.root);
    const directory = store.openDirectory(root, middle, history.directory);
    const file = store.openFile(directory, leaf, history.file, "read");
    const bytes = store.read(file, history.planned.byteLength);
    const exact = store.native.requireExactDirectoryMembers;
    const observeMetadata = store.native.observeNamedPlacementFile;
    if (!exact || !observeMetadata)
      refuse(
        "unsupported-host",
        "Named placement physical readback is unavailable.",
      );
    nativeValue(exact({ parent: root, members: [directory] }));
    nativeValue(exact({ parent: directory, members: [file] }));
    const native = nativeValue(observeMetadata(file));
    if (
      sha256(bytes) !== history.planned.byteSha256 ||
      digest(store.observation(file).metadata) !==
        digest(history.file.metadata) ||
      native.modifiedNs !== history.sourceMtimeNs
    )
      refuse(
        "evidence-mismatch",
        "Named placement file differs from its claim.",
      );
    store.guard();
    return {
      kind: "named-placement-file-readback",
      candidateId: admission.candidateId,
      file: history.file,
      body: history.planned,
      metadata: "current-core-claim",
      native,
      effects: [],
    } as const;
  });
}
