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
  SubtreeMemberPath,
  NamedSubtreeMember,
  PlacementBinding,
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
import type { DirectoryHandle } from "./native-contract.js";
import { maximumEventBytes, maximumInputBytes } from "./limits.js";
import {
  placementMembers,
  placementTop,
  singletonEncoding,
  subtreeOperations,
} from "./native-named-placement-members.js";
import { parseBytes, validateNativeNamedPlacementRecord } from "./schema.js";
import {
  nativeEffect,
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
  expected: PlacementBinding;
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
    collisionKey(placementTop(expected)) === collisionKey("00 Module Admin")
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

export function readNamedPlacementOperations(intent: NamedPlacementIntent) {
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
  if (plan.outcome !== "compiled" || plan.planSha256 !== binding.planSha256)
    refuse(
      "evidence-mismatch",
      "Retained named placement plan differs from its binding.",
    );
  const planned = subtreeOperations(
    plan.plan.operations,
    placementTop(binding),
  );
  const members = placementMembers(binding);
  if (planned.length !== members.length)
    refuse(
      "evidence-mismatch",
      "Retained named placement omits an operation from its subtree.",
    );
  return members.map((member, index) => {
    const selected = planned[index];
    if (
      !selected ||
      (binding.encoding === singletonEncoding &&
        selected.operation.kind !== "copy-regular") ||
      selected.ordinal !== member.operationOrdinal ||
      digest(selected.operation) !== member.operationSha256 ||
      selected.operation.destinationPath !== member.destinationPath.join("/") ||
      selected.operation.source.byteLength !== member.body.byteLength ||
      selected.operation.source.byteSha256 !== member.body.byteSha256
    )
      refuse(
        "evidence-mismatch",
        "Retained named placement operation differs from its binding.",
      );
    return { member, operation: selected.operation };
  });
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
  members: readonly {
    directories: readonly Retained<DirectoryClaim>[];
    file: Retained<FileClaim>;
  }[];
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
    members,
    ready,
    destinationRoot,
    stagingRoot,
  } = input;
  const binding = intent.row.binding;
  const top = placementTop(binding);
  const selected = placementMembers(binding);
  const { attemptId, requestId } = reservation.row;
  const final = location(destinationRoot, top);
  const original = stage.row.stage;
  const proof = "members" in ready.row ? ready.row.members : [ready.row];
  if (
    !ordered([intent, reservation, stage, ready]) ||
    (binding.encoding === singletonEncoding) === "members" in ready.row ||
    members.length !== selected.length ||
    members.length !== proof.length ||
    requestId !== binding.requestId ||
    reservation.row.purpose !== "named-placement" ||
    stage.row.purpose !== reservation.row.purpose ||
    stage.row.requestId !== requestId ||
    stage.row.attemptId !== attemptId ||
    ready.row.intentSha256 !== digest(intent.row) ||
    ready.row.stageReservationSha256 !== digest(reservation.row) ||
    ready.row.stageClaimSha256 !== digest(stage.row) ||
    destinationRoot.object.kind !== "directory" ||
    stagingRoot.object.kind !== "directory" ||
    digest(destinationRoot) !== binding.destinationRootClaimSha256 ||
    original.object.kind !== "directory" ||
    !sameLocation(
      reservation.row.stageLocation,
      location(stagingRoot, attemptId),
    ) ||
    !sameLocation(reservation.row.finalLocation, final) ||
    !sameLocation(original.location, reservation.row.stageLocation) ||
    !sameLocation(stage.row.finalLocation, final)
  )
    return mismatch();

  const used = new Set(
    [destinationRoot, stagingRoot, original].map(({ object }) =>
      digest(object),
    ),
  );
  if (used.size !== 3) return mismatch();
  const directories = new Map<string, string>();
  const bindings: {
    member: NamedSubtreeMember;
    directories: readonly PhysicalClaim[];
    file: PhysicalClaim;
  }[] = [];
  let previousFile = stage.index;
  for (const [index, { directories: folders, file }] of members.entries()) {
    const member = selected[index];
    const retained = proof[index];
    if (!member || !retained) return mismatch();
    const [first, middle, third, fourth] = member.destinationPath;
    const leaf = fourth ?? third;
    const inner = fourth ? [middle, third] : [middle];
    const descendant =
      "descendantDirectoryClaimSha256" in retained
        ? retained.descendantDirectoryClaimSha256
        : undefined;
    const directoryDigests = [
      retained.directoryClaimSha256,
      ...(descendant ? [descendant] : []),
    ];
    if (
      first !== top ||
      folders.length !== inner.length ||
      folders.length !== directoryDigests.length ||
      !ordered([stage, ...folders, file, ready]) ||
      file.index <= previousFile
    )
      return mismatch();

    let parent = original;
    let path = top;
    for (const [level, folder] of folders.entries()) {
      const name = inner[level];
      if (!name) return mismatch();
      path += `/${name}`;
      const claim = folder.row.directory;
      const prior = directories.get(path);
      const folderObject = digest(claim.object);
      const rowDigest = digest(folder.row);
      if (
        folder.row.requestId !== requestId ||
        folder.row.attemptId !== attemptId ||
        rowDigest !== directoryDigests[level] ||
        claim.object.kind !== "directory" ||
        !sameLocation(claim.location, location(parent, name)) ||
        (prior === undefined ? used.has(folderObject) : prior !== rowDigest)
      )
        return mismatch();
      directories.set(path, rowDigest);
      used.add(folderObject);
      parent = claim;
    }
    const data = file.row.file;
    const dataObject = digest(data.object);
    if (
      file.row.requestId !== requestId ||
      file.row.attemptId !== attemptId ||
      retained.fileClaimSha256 !== digest(file.row) ||
      data.object.kind !== "regular" ||
      !sameLocation(data.location, location(parent, leaf)) ||
      file.row.path !== member.destinationPath.join("/") ||
      digest(file.row.planned) !== digest(member.body) ||
      used.has(dataObject)
    )
      return mismatch();
    used.add(dataObject);
    previousFile = file.index;
    bindings.push({
      member,
      directories: folders.map(({ row }) => row.directory),
      file: data,
    });
  }

  return {
    kind: "matched-named-placement-stage",
    destinationAdmissionSha256: binding.destinationAdmissionSha256,
    destinationRoot,
    stagingRoot,
    top,
    stageName: attemptId,
    stage: original,
    root: { ...original, location: final },
    members: bindings,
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

export type MatchedNamedPlacementStage = Extract<
  ReturnType<typeof matchNamedPlacementStageClaims>,
  { kind: "matched-named-placement-stage" }
>;

export function verifyNamedPlacementSubtree(
  store: PublicationStore,
  root: DirectoryHandle,
  members: MatchedNamedPlacementStage["members"],
  sync = false,
) {
  const exact =
    store.native.requireExactDirectoryMembers ??
    refuse("unsupported-host", "Named placement membership is unavailable.");
  const observeMetadata =
    store.native.observeNamedPlacementFile ??
    refuse("unsupported-host", "Named placement metadata is unavailable.");
  const readback = new Map<
    string,
    {
      path: SubtreeMemberPath;
      claim: PhysicalClaim;
      body: NamedSubtreeMember["body"];
      modifiedNs: string;
      ambientProvenance: "absent" | "observed";
    }
  >();
  type Member = MatchedNamedPlacementStage["members"][number];
  function openNode(
    parent: DirectoryHandle,
    level: number,
    entries: readonly Member[],
  ) {
    store.withReadHandles(() => {
      const branches = new Map<
        string,
        { handle: DirectoryHandle; members: Member[] }
      >();
      const files = [];
      for (const entry of entries) {
        const { member, directories, file } = entry;
        const name = member.destinationPath[level + 1];
        if (!name)
          refuse("evidence-mismatch", "Named placement subtree depth differs.");
        const folder = directories[level];
        if (folder) {
          let branch = branches.get(name);
          if (!branch) {
            branch = {
              handle: store.openDirectory(parent, name, folder),
              members: [],
            };
            branches.set(name, branch);
          }
          branch.members.push(entry);
          continue;
        }
        const handle = store.openFile(parent, name, file, "read");
        const payloadSha = sha256(store.read(handle, member.body.byteLength));
        const native = nativeValue(observeMetadata(handle));
        if (
          payloadSha !== member.body.byteSha256 ||
          digest(store.observation(handle).metadata) !==
            digest(file.metadata) ||
          native.modifiedNs !== member.sourceMtimeNs
        )
          refuse(
            "evidence-mismatch",
            "Named placement file differs from its claim.",
          );
        if (sync)
          nativeEffect(
            store.native.syncFile({ interval: store.mutating(), file: handle }),
            "durability-unavailable",
          );
        readback.set(member.operationSha256, {
          path: member.destinationPath,
          claim: file,
          body: member.body,
          ...native,
        });
        files.push(handle);
      }
      const children = [...branches.values()];
      const handles = [...files, ...children.map(({ handle }) => handle)];
      nativeValue(exact({ parent, members: handles }));
      for (const child of children)
        openNode(child.handle, level + 1, child.members);
      nativeValue(exact({ parent, members: handles }));
      if (sync) store.syncDirectory(parent);
    });
  }
  openNode(root, 0, members);
  return members.map(({ member }) => {
    const file = readback.get(member.operationSha256);
    if (!file)
      refuse("evidence-mismatch", "Named placement file readback is absent.");
    return file;
  });
}

export function recheckNamedPlacementSubtree(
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
    const root = store.openDirectory(candidate.root, history.top, history.root);
    const files = verifyNamedPlacementSubtree(store, root, history.members);
    store.guard();
    return { candidateId: admission.candidateId, files };
  });
}
