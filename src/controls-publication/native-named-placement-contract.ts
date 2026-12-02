import { type KeyObject, verify } from "node:crypto";
import { collisionKey } from "../naming/unicode.js";
import { catalogDirectory, openCandidate } from "./candidate.js";
import { digest, encodePublication, equalBytes, sha256 } from "./codec.js";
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
import { maximumInputBytes } from "./limits.js";
import { parseBytes, validateNativeNamedPlacementRecord } from "./schema.js";
import {
  nativeValue,
  type PublicationStore,
  sameLocation,
  sameObject,
} from "./store.js";

const maximumRecordBytes = 8 * 1024;

export function readNamedPlacementRecord(bytes: Uint8Array) {
  if (bytes.byteLength > maximumRecordBytes)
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
    collisionKey(expected.destinationPath[0]) ===
      collisionKey("00 Module Admin")
  )
    return false;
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

export function matchNamedPlacementRetainedClaims(input: {
  intent: Retained<NamedPlacementIntent>;
  reservation: Retained<StageReservation>;
  stage: Retained<StageClaim>;
  directory: Retained<DirectoryClaim>;
  file: Retained<FileClaim>;
  ready: Retained<NamedPlacementReady>;
  promotion: Retained<PromotionIntent>;
  observed: Retained<PromotionObserved>;
  settled: Retained<NamedPlacementSettled>;
  destinationRoot: PhysicalClaim;
  stagingRoot: PhysicalClaim;
}) {
  const {
    intent,
    reservation,
    stage,
    directory,
    file,
    ready,
    promotion,
    observed,
    settled,
    destinationRoot,
    stagingRoot,
  } = input;
  const binding = intent.row.binding;
  const [top, middle, leaf] = binding.destinationPath;
  const { attemptId, requestId } = reservation.row;
  const final = location(destinationRoot, top);
  const original = stage.row.stage;
  if (
    !ordered([
      intent,
      reservation,
      stage,
      directory,
      file,
      ready,
      promotion,
      observed,
      settled,
    ]) ||
    requestId !== binding.requestId ||
    reservation.row.purpose !== "named-placement" ||
    stage.row.purpose !== reservation.row.purpose ||
    [stage, directory, file, promotion, observed].some(
      ({ row }) => row.requestId !== requestId || row.attemptId !== attemptId,
    ) ||
    ready.row.intentSha256 !== digest(intent.row) ||
    ready.row.stageReservationSha256 !== digest(reservation.row) ||
    ready.row.stageClaimSha256 !== digest(stage.row) ||
    ready.row.directoryClaimSha256 !== digest(directory.row) ||
    ready.row.fileClaimSha256 !== digest(file.row) ||
    settled.row.readySha256 !== digest(ready.row) ||
    settled.row.promotionIntentSha256 !== digest(promotion.row) ||
    settled.row.promotionObservedSha256 !== digest(observed.row) ||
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
    digest(file.row.planned) !== digest(binding.body) ||
    digest(promotion.row.source) !== digest(original) ||
    !sameLocation(promotion.row.destination, final) ||
    !sameObject(observed.row.object, original.object) ||
    !sameLocation(observed.row.from, original.location) ||
    !sameLocation(observed.row.to, final)
  )
    return {
      kind: "refused",
      code: "named-placement-history-mismatch",
    } as const;

  return {
    kind: "matched-named-placement-history",
    destinationAdmissionSha256: binding.destinationAdmissionSha256,
    destinationRoot,
    stagingRoot,
    path: binding.destinationPath,
    stageName: attemptId,
    root: { ...original, location: final },
    directory: directory.row.directory,
    file: file.row.file,
    planned: file.row.planned,
  } as const;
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
    if (
      sha256(bytes) !== history.planned.byteSha256 ||
      digest(store.observation(file).metadata) !== digest(history.file.metadata)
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
      effects: [],
    } as const;
  });
}
