import { collisionKey } from "../naming/unicode.js";
import { catalogDirectory, openCandidate } from "./candidate.js";
import { digest } from "./codec.js";
import { PublicationFailure, refuse, recover } from "./failure.js";
import type {
  NamedPlacementIntent,
  NamedSubtreeMemberClaims,
  PlacementBinding,
  NamedPlacementReady,
  NamedPlacementSettled,
} from "./generated/native-named-placement-3.js";
import type {
  DirectoryHandle,
  NamedPlacementDonor,
  RegularHandle,
} from "./native-contract.js";
import {
  type NamedPlacementMember,
  metadataSubtreeEncoding,
  placementSourceLocations,
  isDirectPlacement,
  placementMembers,
  placementTop,
  requireOrdinaryPlacementRuntime,
  requirePairedPlacementProfile,
  singletonEncoding,
} from "./native-named-placement-members.js";
import {
  matchNamedPlacementStageClaims,
  type NamedPlacementSlot,
  openNamedPlacementSlot,
  readNamedPlacementOperations,
  readNamedPlacementPlan,
  readNamedPlacementRecord,
  recheckNamedPlacementSubtree,
  verifyNamedPlacementSlot,
  verifyNamedPlacementApproval,
} from "./native-named-placement-contract.js";
import { readFinderArchiveOmissions } from "./native-named-placement-finder.js";
import {
  namedPlacementRecord,
  retainedNamedPlacementRoots,
  retainedNamedPlacementSettlement,
  retainedNamedPlacementStage,
} from "./native-named-placement-history.js";
import {
  checkNamedPlacementTemplate,
  deriveNamedPlacementPreparation,
  type NamedPlacementPreparationInput,
  requireNamedPlacementScaffold,
} from "./native-named-placement-preparation.js";
import { NativeSourceFailure, signedTime } from "./native-source-framing.js";
import {
  readInstalledNamedPlacementSigner,
  readInstalledSource,
} from "./native-source-policy.js";
import {
  nativeIntent,
  requireOwnedNamedPlacementSource,
  withOwnedNamedPlacementMembers,
} from "./native-source-reader.js";
import {
  allowPairedNamedPlacementAppend,
  type PairedPlacementAppend,
  readNamedPlacementSourceMetadata,
} from "./native-named-placement-source-metadata.js";
import { type RuntimeContext, withPublicationOwner } from "./owner.js";
import {
  nativeEffect,
  nativeValue,
  type PublicationStore,
  sameObject,
} from "./store.js";

export function namedPlacementSelectionsForCandidate(
  store: PublicationStore,
  candidateId: string,
) {
  const admission = store
    .mixedRecords()
    .findKind(
      "generated-candidate-admitted",
      (row) => row.candidateId === candidateId,
    );
  return admission
    ? retainedNamedPlacementRoots(store, digest(admission)).map(
        ({ selection }) => selection,
      )
    : [];
}

type SettlementSelection = {
  requestId: string;
  expectedSettlementSha256: string;
};

function requireRetainedSettlement(
  store: PublicationStore,
  input: SettlementSelection,
) {
  const retained = namedPlacementRecord(store, input.requestId);
  const settlement = retained?.settled;
  if (!settlement || digest(settlement) !== input.expectedSettlementSha256)
    refuse(
      "unowned-output",
      "Named placement settlement is absent or differs.",
    );
  return retainedNamedPlacementSettlement(store, settlement);
}

function readSettledPlacement(
  store: PublicationStore,
  input: SettlementSelection,
) {
  const { intent, claims } = requireRetainedSettlement(store, input);
  if (intent.binding.encoding === metadataSubtreeEncoding)
    store.withReadHandles(() => readQualifiedPlacementMetadata(store, intent));
  const operations = readNamedPlacementOperations(intent);
  const { candidateId, files } = recheckNamedPlacementSubtree(store, claims);
  const common = {
    candidateId,
    settlementSha256: input.expectedSettlementSha256,
    effects: [],
  } as const;
  const binding = intent.binding;
  if (binding.encoding === singletonEncoding) {
    const operation = operations[0]?.operation;
    const file = files[0];
    if (operation?.kind !== "copy-regular" || !file || file.path.length !== 3)
      refuse("evidence-mismatch", "Named placement member is absent.");
    return {
      kind: "settled-named-placement",
      ...common,
      binding,
      operation,
      file: { ...file, path: file.path },
    } as const;
  }
  const members = operations.map(({ operation, member }, index) => {
    const file = files[index];
    if (!file) refuse("evidence-mismatch", "Named subtree member is absent.");
    return { operationSha256: member.operationSha256, operation, file };
  });
  return {
    kind: "settled-named-subtree",
    ...common,
    binding,
    members,
  } as const;
}

export function readSettledNamedPlacement(
  store: PublicationStore,
  input: SettlementSelection,
) {
  const result = readSettledPlacement(store, input);
  if (result.kind !== "settled-named-placement")
    refuse(
      "unsupported-effect",
      "Named subtree requires its complete typed reader.",
    );
  return result;
}

export function readSettledNamedSubtree(
  store: PublicationStore,
  input: SettlementSelection,
) {
  const result = readSettledPlacement(store, input);
  if (result.kind !== "settled-named-subtree")
    refuse(
      "unsupported-effect",
      "Single named placement requires its typed reader.",
    );
  return result;
}

export function readSettledPlacementMembers(
  store: PublicationStore,
  input: SettlementSelection,
) {
  const settled = readSettledPlacement(store, input);
  const binding = settled.binding;
  const operations =
    settled.kind === "settled-named-placement"
      ? [{ operation: settled.operation, file: settled.file }]
      : settled.members;
  const members = placementMembers(binding).map((member, index) => {
    const current = operations[index];
    if (!current)
      refuse("evidence-mismatch", "Settled placement operation is absent.");
    return {
      ...current,
      operationOrdinal: member.operationOrdinal,
      operationSha256: member.operationSha256,
      sourceReceiptSha256: binding.sourceReceiptSha256,
      sourceMemberOrdinal: member.sourceMemberOrdinal,
    };
  });
  return {
    kind: settled.kind,
    requestId: binding.requestId,
    candidateId: settled.candidateId,
    settlementSha256: settled.settlementSha256,
    members,
  } as const;
}

function currentNamedPlacementInput(
  store: PublicationStore,
  release: string,
  intent: NamedPlacementIntent,
  context: RuntimeContext,
) {
  const { binding } = intent;
  const signer = readInstalledNamedPlacementSigner(
    store,
    context.exclusionPaths,
  );
  if (
    binding.authority.writerReleaseSha256 !== release ||
    binding.authority.registrationSha256 !== signer.registrationSha256 ||
    !verifyNamedPlacementApproval({
      intent,
      expected: binding,
      installedApprovalKey: signer.key,
    })
  )
    refuse(
      "evidence-mismatch",
      "Named placement approval no longer matches its installed owner.",
    );
  const source = store.recordByDigest(binding.sourceAdmissionSha256);
  const target = store.recordByDigest(binding.destinationAdmissionSha256);
  if (
    source?.kind !== "native-source-admitted" ||
    target?.kind !== "generated-candidate-admitted"
  )
    recover(
      "journal-recovery-required",
      "Named placement endpoints are not retained.",
    );
  const sourceIntent = nativeIntent(store, {
    candidateId: source.scope.candidateId,
  });
  if (!sourceIntent)
    recover(
      "journal-recovery-required",
      "Named placement source intent is absent.",
    );
  const installed = readInstalledSource(
    store,
    sourceIntent.source.sourceKey,
    context.exclusionPaths,
  );
  if (
    installed.generation.sha256 !==
      sourceIntent.source.policyGenerationDigest ||
    signer.registrationSha256 !== sourceIntent.source.deploymentDigest ||
    installed.exclusionsDigest !== sourceIntent.source.exclusionsDigest
  )
    refuse("evidence-mismatch", "Named placement source policy changed.");
  return { source, target, ...readNamedPlacementPlan(intent) };
}

function requireCurrentPlacementScaffold(
  store: PublicationStore,
  candidate: ReturnType<typeof openCandidate>,
  binding: PlacementBinding,
  active?: DirectoryHandle | RegularHandle,
) {
  const prior = requireNamedPlacementScaffold(store, candidate, active);
  const top = collisionKey(placementTop(binding));
  if (
    prior.some((owned) => collisionKey(owned.top) === top) ||
    (binding.encoding === singletonEncoding
      ? prior.length !== 0
      : digest(prior.map(({ selection }) => selection)) !==
        binding.priorSettlementsSha256)
  )
    refuse(
      "evidence-mismatch",
      "Named placement prior settlement prefix differs.",
    );
  return prior.length;
}

function stageMember(
  store: PublicationStore,
  input: {
    subtree: DirectoryHandle;
    requestId: string;
    attemptId: string;
    member: NamedPlacementMember;
    source: NamedPlacementDonor;
    stageLeaf?: string;
  },
): NamedSubtreeMemberClaims {
  const { subtree, requestId, attemptId, member, source } = input;
  const path = member.destinationPath.join("/");
  const leaf = input.stageLeaf ?? member.destinationPath.at(-1);
  if (!leaf)
    recover(
      "uncertain-claim",
      "Named placement raw leaf is absent.",
      requestId,
    );
  let directory = subtree;
  const directoryDigests = [];
  for (const name of member.destinationPath.slice(1, -1)) {
    directory = store.directory(directory, name, requestId, attemptId);
    const object = store.observation(directory).object;
    const claim = store
      .mixedRecords()
      .findKind(
        "directory-claimed",
        (row) =>
          row.requestId === requestId &&
          row.attemptId === attemptId &&
          sameObject(row.directory.object, object),
      );
    if (!claim)
      recover(
        "uncertain-claim",
        "Named placement stage lacks a directory claim.",
        requestId,
      );
    directoryDigests.push(digest(claim));
  }
  const { file, claim } = store.claimFile(directory, leaf, {
    requestId,
    attemptId,
    path,
    planned: member.body,
  });
  const body = {
    interval: store.mutating(),
    source,
    file,
    expectedObject: claim.object,
    length: member.body.byteLength,
    sha256: member.body.byteSha256,
  };
  const attributes =
    "sourceMetadata" in member ? member.sourceMetadata : undefined;
  if (attributes?.kind === "quarantine-and-last-use") {
    const stage =
      store.native.stagePairedNamedPlacementFile ??
      refuse(
        "unsupported-host",
        "Guarded paired placement staging is unavailable.",
      );
    const modified = signedTime(member.sourceMtimeNs);
    nativeEffect(
      stage({
        ...body,
        seconds: String(modified.seconds),
        nanoseconds: Number(modified.nanoseconds),
        targetGid: claim.metadata.gid,
        attributes,
      }),
    );
  } else {
    const setter = store.native.setNamedPlacementTime;
    const observe = store.native.observeNamedPlacementFile;
    const copy = store.native.copyNamedPlacementData;
    if (!setter || !observe || !copy)
      refuse(
        "unsupported-host",
        "Guarded named placement data and metadata are unavailable.",
      );
    nativeEffect(copy(body));
    const current = nativeValue(observe(file));
    if (current.modifiedNs !== member.sourceMtimeNs) {
      const modified = signedTime(member.sourceMtimeNs);
      nativeEffect(
        setter({
          interval: body.interval,
          file,
          expectedObject: claim.object,
          seconds: String(modified.seconds),
          nanoseconds: Number(modified.nanoseconds),
        }),
      );
    }
  }
  nativeEffect(
    store.native.syncFile({ interval: store.mutating(), file }),
    "durability-unavailable",
  );
  store.syncDirectory(directory);
  const retainedFile = store
    .mixedRecords()
    .findKind(
      "file-claimed",
      (row) =>
        row.requestId === requestId &&
        row.attemptId === attemptId &&
        row.path === path &&
        sameObject(row.file.object, claim.object),
    );
  if (!retainedFile)
    recover(
      "uncertain-claim",
      "Named placement stage lacks a file claim.",
      requestId,
    );
  const fileClaimSha256 = digest(retainedFile);
  const [
    directoryClaimSha256,
    descendantDirectoryClaimSha256,
    thirdDirectorySha256,
  ] = directoryDigests;
  if (directoryClaimSha256 && directoryDigests.length <= 2)
    return {
      directoryClaimSha256,
      ...(descendantDirectoryClaimSha256
        ? { descendantDirectoryClaimSha256 }
        : {}),
      fileClaimSha256,
    };
  if (
    directoryClaimSha256 &&
    descendantDirectoryClaimSha256 &&
    thirdDirectorySha256
  )
    return {
      directoryClaimsSha256: [
        directoryClaimSha256,
        descendantDirectoryClaimSha256,
        thirdDirectorySha256,
      ],
      fileClaimSha256,
    };
  return { directoryClaimsSha256: [], fileClaimSha256 };
}

function stageNamedPlacement(
  store: PublicationStore,
  intent: NamedPlacementIntent,
  inputs: ReturnType<typeof currentNamedPlacementInput>,
): NamedPlacementReady {
  const binding = intent.binding;
  const { requestId } = binding;
  const candidate = openCandidate(store, inputs.target.candidateId);
  requireCurrentPlacementScaffold(store, candidate, binding);
  const staging = catalogDirectory(store, "staging");
  const prior = store
    .records()
    .filter((row) => row.kind === "stage-reserved")
    .filter(
      (row) => row.purpose === "named-placement" && row.requestId === requestId,
    );
  if (
    prior.length >= 3 &&
    !prior.some((reservation) =>
      store
        .mixedRecords()
        .findKind(
          "stage-claimed",
          (row) => row.attemptId === reservation.attemptId,
        ),
    )
  )
    recover(
      "uncertain-claim",
      "Named placement stage attempts are exhausted.",
      requestId,
    );
  return withOwnedNamedPlacementMembers(
    store,
    {
      sourceCandidateId: inputs.source.scope.candidateId,
      sourceReceiptSha256: binding.sourceReceiptSha256,
      manifestSha256: binding.sourceManifestSha256,
    },
    (openMember) => {
      const stageInput = {
        requestId,
        staging,
        finalParent: candidate.root,
        finalName: placementTop(binding),
        purpose: "named-placement" as const,
      };
      const placement = isDirectPlacement(binding)
        ? { kind: "regular" as const, ...store.stagedRegular(stageInput) }
        : { kind: "directory" as const, ...store.stage(stageInput) };
      const attemptId = placement.claim.attemptId;
      const rows = inputs.operations.map(({ member, operation }) =>
        store.withReadHandles(() => {
          const source = openMember({
            ordinal: member.sourceMemberOrdinal,
            memberSha256: member.sourceMemberSha256,
            rawPathComponents: placementSourceLocations(
              operation.source.pathHex,
              binding.encoding === singletonEncoding,
            ),
            bytes: member.body,
          });
          return stageMember(store, {
            subtree:
              placement.kind === "directory" ? placement.handle : staging,
            ...(placement.kind === "regular" ? { stageLeaf: attemptId } : {}),
            requestId,
            attemptId,
            member,
            source,
          });
        }),
      );
      const [first, ...rest] = rows;
      if (!first)
        recover(
          "uncertain-claim",
          "Named placement has no retained members.",
          requestId,
        );
      const common = {
        schemaVersion: 3,
        kind: "native-named-placement-ready",
        intentSha256: digest(intent),
        stageReservationSha256: digest(placement.reservation),
        stageClaimSha256: digest(placement.claim),
      } as const;
      let ready: NamedPlacementReady;
      if (binding.encoding === singletonEncoding) {
        if (!("directoryClaimSha256" in first))
          recover(
            "uncertain-claim",
            "Single named placement lacks its directory claim.",
            requestId,
          );
        ready = {
          ...common,
          directoryClaimSha256: first.directoryClaimSha256,
          fileClaimSha256: first.fileClaimSha256,
        };
      } else ready = { ...common, members: [first, ...rest] };
      const verified = matchNamedPlacementStageClaims(
        retainedNamedPlacementStage(store, ready, store.mixedRecords().length),
      );
      if (verified.kind === "refused")
        recover(
          "uncertain-claim",
          "Named placement stage histories differ.",
          requestId,
        );
      const slot = openNamedPlacementSlot(
        store,
        staging,
        attemptId,
        placement.claim.stage,
      );
      verifyNamedPlacementSlot(store, slot, verified.members);
      if (placement.kind === "directory") store.syncDirectory(placement.handle);
      store.syncDirectory(staging);
      requireCurrentPlacementScaffold(store, candidate, binding);
      store.append(ready);
      return ready;
    },
  );
}

function settleNamedPlacement(
  store: PublicationStore,
  intent: NamedPlacementIntent,
  ready: NamedPlacementReady,
  candidateId: string,
) {
  const requestId = intent.binding.requestId;
  const stage = matchNamedPlacementStageClaims(
    retainedNamedPlacementStage(store, ready),
  );
  if (stage.kind === "refused")
    recover(
      "journal-recovery-required",
      "Named placement stage claim changed.",
      requestId,
    );
  const { top } = stage;
  const candidate = openCandidate(store, candidateId);
  const staging = catalogDirectory(store, "staging");
  const priorPromotion = store
    .mixedRecords()
    .findKind(
      "promotion-intent",
      (row) => row.requestId === requestId && row.attemptId === stage.stageName,
    );
  const final = nativeValue(
    store.native.observeAt(candidate.root, store.name(top)),
  );
  const former = nativeValue(
    store.native.observeAt(staging, store.name(stage.stageName)),
  );
  let slot: NamedPlacementSlot;
  if (final.kind === "present") {
    if (
      !priorPromotion ||
      former.kind !== "absent" ||
      !sameObject(final.observation.object, stage.root.object)
    )
      refuse("unowned-output", "The final named placement cannot be adopted.");
    slot = openNamedPlacementSlot(store, candidate.root, top, stage.root);
    requireCurrentPlacementScaffold(
      store,
      candidate,
      intent.binding,
      slot.handle,
    );
  } else {
    requireCurrentPlacementScaffold(store, candidate, intent.binding);
    slot = openNamedPlacementSlot(store, staging, stage.stageName, stage.stage);
  }
  verifyNamedPlacementSlot(store, slot, stage.members);
  store.promote({
    requestId,
    attemptId: stage.stageName,
    sourceParent: staging,
    sourceName: stage.stageName,
    claim: stage.stage,
    destinationParent: candidate.root,
    destinationName: top,
  });
  verifyNamedPlacementSlot(store, slot, stage.members, true);
  if (slot.kind === "directory") store.syncDirectory(slot.handle);
  store.syncDirectory(staging);
  store.syncDirectory(candidate.root);
  requireCurrentPlacementScaffold(
    store,
    candidate,
    intent.binding,
    slot.handle,
  );
  const promotion = store
    .mixedRecords()
    .findKind(
      "promotion-intent",
      (row) => row.requestId === requestId && row.attemptId === stage.stageName,
    );
  const observed = store
    .mixedRecords()
    .findKind(
      "promotion-observed",
      (row) => row.requestId === requestId && row.attemptId === stage.stageName,
    );
  if (!promotion || !observed)
    recover(
      "uncertain-publication",
      "Named placement relocation lacks retained proof.",
      requestId,
    );
  const settled = {
    schemaVersion: 3,
    kind: "native-named-placement-settled",
    readySha256: digest(ready),
    promotionIntentSha256: digest(promotion),
    promotionObservedSha256: digest(observed),
  } satisfies NamedPlacementSettled;
  store.append(settled);
  return {
    ...readSettledPlacement(store, {
      requestId,
      expectedSettlementSha256: digest(settled),
    }),
    effects: [
      ...(final.kind === "absent" ? ["named-subtree-promoted"] : []),
      "named-placement-completion-recorded",
    ],
  };
}

type PlacementRequest =
  | {
      kind: "fresh";
      preparation: NamedPlacementPreparationInput;
      approval: NamedPlacementIntent;
    }
  | {
      kind: "retry";
      requestId: string;
      context: RuntimeContext;
      preservePairedSourceMetadata?: true;
    };

function requirePlacementProfile(binding: PlacementBinding, paired?: true) {
  if (paired) requirePairedPlacementProfile(binding);
  else requireOrdinaryPlacementRuntime(binding);
}

function readQualifiedPlacementMetadata(
  store: PublicationStore,
  intent: NamedPlacementIntent,
) {
  try {
    return readNamedPlacementSourceMetadata(store, intent);
  } catch (error) {
    if (!(error instanceof NativeSourceFailure)) throw error;
    refuse(
      "evidence-mismatch",
      `Named placement retained metadata qualification failed. ${error.message}`,
    );
  }
}

type WithExecution<T> = T extends { effects: readonly string[] }
  ? Omit<T, "effects"> & { effects: readonly string[]; replayed: boolean }
  : never;
type PlacementExecution = WithExecution<
  ReturnType<typeof readSettledPlacement>
>;

function executeNamedPlacement(
  request: PlacementRequest,
  owner: typeof withPublicationOwner,
) {
  const requestId =
    request.kind === "fresh"
      ? request.preparation.requestId
      : request.requestId;
  const context =
    request.kind === "fresh" ? request.preparation.context : request.context;
  const paired =
    request.kind === "fresh"
      ? request.preparation.preservePairedSourceMetadata
      : request.preservePairedSourceMetadata;
  let current: ReturnType<typeof currentNamedPlacementInput> | undefined;
  let approved: NamedPlacementIntent | undefined;
  let pairedAppend: PairedPlacementAppend | undefined;
  function checkRetained(store: PublicationStore) {
    const prior = namedPlacementRecord(store, requestId);
    if (prior) requirePlacementProfile(prior.intent.binding, paired);
    if (
      prior &&
      request.kind === "fresh" &&
      digest(prior.intent) !== digest(request.approval)
    )
      refuse(
        "request-conflict",
        "Named placement request already owns different approved bytes.",
      );
    return prior;
  }
  return owner<PlacementExecution>({
    mutate: true,
    existingOnly: true,
    family: "named-placement",
    requestId,
    context,
    completed(store) {
      const prior = checkRetained(store);
      if (prior?.settled)
        return {
          ...readSettledPlacement(store, {
            requestId,
            expectedSettlementSha256: digest(prior.settled),
          }),
          replayed: true,
        };
    },
    validateBeforeSync(store, release) {
      const prior = checkRetained(store);
      if (prior) approved = prior.intent;
      else if (request.kind === "fresh") {
        const checked = checkNamedPlacementTemplate(request.preparation);
        const expected = deriveNamedPlacementPreparation(
          store,
          release,
          request.preparation,
          checked,
        );
        const signer = readInstalledNamedPlacementSigner(
          store,
          context.exclusionPaths,
        );
        if (
          !verifyNamedPlacementApproval({
            intent: request.approval,
            expected: expected.binding,
            installedApprovalKey: signer.key,
          })
        )
          refuse(
            "evidence-mismatch",
            "Named placement change lacks the exact installed approval.",
          );
        approved = request.approval;
      } else
        refuse(
          "unknown-candidate",
          "No retained named placement request exists.",
        );
      const intent = approved;
      const input = currentNamedPlacementInput(store, release, intent, context);
      if (prior?.ready && input.archivesFinderStore)
        store.withReadHandles(() => {
          try {
            requireOwnedNamedPlacementSource(store, {
              sourceCandidateId: input.source.scope.candidateId,
              sourceReceiptSha256: intent.binding.sourceReceiptSha256,
              manifestSha256: intent.binding.sourceManifestSha256,
            });
          } catch (error) {
            if (!(error instanceof NativeSourceFailure)) throw error;
            refuse(
              "evidence-mismatch",
              `Pending named placement source qualification failed. ${error.message}`,
            );
          }
        });
      current = input;
      if (
        !store.native.copyNamedPlacementData ||
        !store.native.requireNamedPlacementHash ||
        !store.native.requireNamedPlacementChildren ||
        !store.native.observeNamedPlacementFile ||
        !store.native.setNamedPlacementTime ||
        (paired &&
          (!store.native.stagePairedNamedPlacementFile ||
            !store.native.observePairedNamedPlacementFile))
      )
        refuse(
          "unsupported-host",
          "Guarded named placement streaming is unavailable.",
        );
      if (paired)
        store.withReadHandles(() => {
          if (prior) {
            readQualifiedPlacementMetadata(store, intent);
            return;
          }
          try {
            pairedAppend = allowPairedNamedPlacementAppend(
              store,
              release,
              intent,
              context.exclusionPaths,
            );
          } catch (error) {
            if (!(error instanceof NativeSourceFailure)) throw error;
            refuse(
              "evidence-mismatch",
              `Paired placement source qualification failed. ${error.message}`,
            );
          }
        });
      const members = placementMembers(intent.binding);
      const size = members.reduce(
        (bytes, member) => bytes + member.body.byteLength,
        0,
      );
      const requiredLedgerBytes =
        128 * 1024 +
        members.length * 8192 +
        (prior
          ? 0
          : (pairedAppend
              ? store.preflightPairedNamedPlacement(intent, pairedAppend)
              : store.preflightRecord(intent)
            ).byteLength + 1);
      store.requireAppendCapacity(requiredLedgerBytes, 24 + members.length * 4);
      store.withReadHandles(() => {
        const candidate = openCandidate(store, input.target.candidateId);
        const headroom = nativeValue(
          store.native.acquisitionHeadroomSync({
            owner: store.anchor,
            destination: candidate.root,
            ledger: store.ledger,
            additionalDescriptors: Math.max(
              48,
              retainedNamedPlacementRoots(store, digest(input.target)).length +
                28,
            ),
            destinationBytes: BigInt(size),
            ledgerBytes: BigInt(requiredLedgerBytes),
          }),
        );
        if (headroom !== "available")
          refuse(
            "unsupported-effect",
            "Named placement cannot reserve its bounded physical headroom.",
          );
      });
    },
    run(store) {
      if (!approved || !current)
        recover(
          "uncertain-publication",
          "Named placement exact inputs were not prepared.",
          requestId,
        );
      const prior = checkRetained(store);
      if (!prior) {
        if (pairedAppend)
          store.appendPairedNamedPlacement(approved, pairedAppend);
        else store.append(approved);
      }
      const ready =
        prior?.ready ?? stageNamedPlacement(store, approved, current);
      return {
        ...settleNamedPlacement(
          store,
          approved,
          ready,
          current.target.candidateId,
        ),
        replayed: false,
      };
    },
  });
}

export function applyNamedPlacement(
  input: NamedPlacementPreparationInput & { approvalBytes: Uint8Array },
  owner: typeof withPublicationOwner = withPublicationOwner,
) {
  const approval = readNamedPlacementRecord(input.approvalBytes);
  if (approval.kind !== "native-named-placement-intent")
    refuse(
      "invalid-controls",
      "An exact named placement approval is required.",
    );
  try {
    requirePlacementProfile(
      approval.binding,
      input.preservePairedSourceMetadata,
    );
  } catch (error) {
    if (!(error instanceof PublicationFailure)) throw error;
    return Promise.resolve(error.result);
  }
  return executeNamedPlacement(
    {
      kind: "fresh",
      approval,
      preparation: {
        ...input,
        template: new Uint8Array(input.template),
        templateAcceptance: new Uint8Array(input.templateAcceptance),
        finderArchiveOmissions: readFinderArchiveOmissions(
          input.finderArchiveOmissions,
        ),
        ...(input.expectedSourcePathsHex && {
          expectedSourcePathsHex: [...input.expectedSourcePathsHex],
        }),
        context: { exclusionPaths: [...input.context.exclusionPaths] },
      },
    },
    owner,
  );
}

export function retryNamedPlacement(
  requestId: string,
  context: RuntimeContext,
  preservePairedSourceMetadata?: true,
  owner: typeof withPublicationOwner = withPublicationOwner,
) {
  return executeNamedPlacement(
    {
      kind: "retry",
      requestId,
      context: { exclusionPaths: [...context.exclusionPaths] },
      ...(preservePairedSourceMetadata ? { preservePairedSourceMetadata } : {}),
    },
    owner,
  );
}

export function inspectNamedPlacement(
  input: { requestId: string; expectedSettlementSha256: string },
  context: RuntimeContext,
  owner: typeof withPublicationOwner = withPublicationOwner,
) {
  return owner({
    mutate: false,
    context: { exclusionPaths: [...context.exclusionPaths] },
    run(store) {
      return readSettledPlacement(store, input);
    },
  });
}

export function inspectNamedPlacementSourceMetadata(
  input: SettlementSelection,
  context: RuntimeContext,
) {
  const request = { ...input };
  return withPublicationOwner({
    mutate: false,
    context: { exclusionPaths: [...context.exclusionPaths] },
    run(store) {
      const { intent } = requireRetainedSettlement(store, request);
      return {
        ...readQualifiedPlacementMetadata(store, intent),
        settlementSha256: request.expectedSettlementSha256,
      };
    },
  });
}
