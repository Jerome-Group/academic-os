import { catalogDirectory, openCandidate } from "./candidate.js";
import { digest, equalBytes, sha256 } from "./codec.js";
import { refuse, recover } from "./failure.js";
import type {
  NamedPlacementIntent,
  NamedPlacementReady,
  NamedPlacementSettled,
} from "./generated/native-named-placement-3.js";
import type { DirectoryHandle } from "./native-contract.js";
import {
  matchNamedPlacementStageClaims,
  readNamedPlacementOperation,
  readNamedPlacementRecord,
  recheckNamedPlacementFile,
  verifyNamedPlacementApproval,
} from "./native-named-placement-contract.js";
import {
  namedPlacementRecord,
  retainedNamedPlacementSettlement,
  retainedNamedPlacementStage,
} from "./native-named-placement-history.js";
import {
  checkNamedPlacementTemplate,
  deriveNamedPlacementPreparation,
  type NamedPlacementPreparationInput,
  requireNamedPlacementScaffold,
} from "./native-named-placement-preparation.js";
import { signedTime } from "./native-source-framing.js";
import {
  readInstalledNamedPlacementSigner,
  readInstalledSource,
} from "./native-source-policy.js";
import {
  nativeIntent,
  readOwnedNativeMemberBytes,
} from "./native-source-reader.js";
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
  if (!admission) return [];
  const admissionSha256 = digest(admission);
  return store.mixedRecords().flatMap((row) => {
    if (row.kind !== "native-named-placement-settled") return [];
    const ready = store.recordByDigest(row.readySha256);
    const intent =
      ready?.kind === "native-named-placement-ready"
        ? store.recordByDigest(ready.intentSha256)
        : undefined;
    if (intent?.kind !== "native-named-placement-intent")
      recover(
        "journal-recovery-required",
        "Named placement settlement lacks its intent.",
      );
    if (intent.binding.destinationAdmissionSha256 !== admissionSha256)
      return [];
    return [
      { requestId: intent.binding.requestId, settlementSha256: digest(row) },
    ];
  });
}

export function readSettledNamedPlacement(
  store: PublicationStore,
  input: { requestId: string; expectedSettlementSha256: string },
) {
  const retained = namedPlacementRecord(store, input.requestId);
  const settlement = retained?.settled;
  if (!settlement || digest(settlement) !== input.expectedSettlementSha256)
    refuse(
      "unowned-output",
      "Named placement settlement is absent or differs.",
    );
  const { intent, claims } = retainedNamedPlacementSettlement(
    store,
    settlement,
  );
  const operation = readNamedPlacementOperation(intent);
  const current = recheckNamedPlacementFile(store, claims);
  return {
    kind: "settled-named-placement",
    candidateId: current.candidateId,
    settlementSha256: input.expectedSettlementSha256,
    binding: intent.binding,
    operation,
    file: {
      path: intent.binding.destinationPath,
      claim: current.file,
      body: current.body,
      ...current.native,
    },
    effects: [],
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
  return { source, target, operation: readNamedPlacementOperation(intent) };
}

function requireStageFile(
  store: PublicationStore,
  parent: DirectoryHandle,
  name: string,
  claim: import("./generated/publication-contract-1.js").PhysicalClaim,
  intent: NamedPlacementIntent,
) {
  const file = store.openFile(parent, name, claim, "read");
  const observeMetadata = store.native.observeNamedPlacementFile;
  if (!observeMetadata)
    refuse(
      "unsupported-host",
      "Named placement file observation is unavailable.",
    );
  const current = nativeValue(observeMetadata(file));
  const { body, sourceMtimeNs } = intent.binding;
  if (
    current.modifiedNs !== sourceMtimeNs ||
    digest(store.observation(file).metadata) !== digest(claim.metadata) ||
    sha256(store.read(file, body.byteLength)) !== body.byteSha256
  )
    recover(
      "uncertain-publication",
      "Named placement staged file differs from the frozen plan.",
    );
  return file;
}

function stageNamedPlacement(
  store: PublicationStore,
  intent: NamedPlacementIntent,
  inputs: ReturnType<typeof currentNamedPlacementInput>,
): NamedPlacementReady {
  const requestId = intent.binding.requestId;
  const candidate = openCandidate(store, inputs.target.candidateId);
  requireNamedPlacementScaffold(store, candidate);
  const setter = store.native.setNamedPlacementTime;
  const requireMembers = store.native.requireExactDirectoryMembers;
  if (!setter || !requireMembers || !store.native.observeNamedPlacementFile)
    refuse(
      "unsupported-host",
      "The guarded named placement profile is unavailable.",
    );
  const [top, middle, leaf] = intent.binding.destinationPath;
  const staging = catalogDirectory(store, "staging");
  const prior = store
    .records()
    .filter((row) => row.kind === "stage-reserved")
    .filter(
      ({ purpose, requestId: id }) =>
        purpose === "named-placement" && id === requestId,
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
  store.requireAppendCapacity(128 * 1024, 24);
  const raw = Buffer.from(inputs.operation.source.pathHex, "hex").toString(
    "latin1",
  );
  const [first, second, third, excess] = raw.split("/");
  if (!first || !second || !third || excess !== undefined)
    recover(
      "journal-recovery-required",
      "Named placement source path is outside its scope.",
      requestId,
    );
  const bytes = readOwnedNativeMemberBytes(store, {
    sourceCandidateId: inputs.source.scope.candidateId,
    sourceReceiptSha256: intent.binding.sourceReceiptSha256,
    ordinal: intent.binding.sourceMemberOrdinal,
    rawPathComponents: [
      Buffer.from(first, "latin1").toString("base64"),
      Buffer.from(second, "latin1").toString("base64"),
      Buffer.from(third, "latin1").toString("base64"),
    ],
    bytes: intent.binding.body,
  });
  const subtree = store.stage({
    requestId,
    staging,
    purpose: "named-placement",
    finalParent: candidate.root,
    finalName: top,
  });
  const attemptId = subtree.claim.attemptId;
  const directory = store.directory(
    subtree.handle,
    middle,
    requestId,
    attemptId,
  );
  const retainedFile = store
    .mixedRecords()
    .findKind(
      "file-claimed",
      (row) => row.requestId === requestId && row.attemptId === attemptId,
    );
  let completeClaim:
    | import("./generated/publication-contract-1.js").PhysicalClaim
    | undefined;
  if (retainedFile) {
    const priorFile = store.openFile(
      directory,
      leaf,
      retainedFile.file,
      "read",
    );
    const prefix = store.read(priorFile);
    if (
      digest(retainedFile.planned) !== digest(intent.binding.body) ||
      prefix.byteLength > bytes.byteLength ||
      !equalBytes(prefix, bytes.subarray(0, prefix.byteLength))
    )
      recover(
        "uncertain-publication",
        "Named placement retained file prefix differs.",
        requestId,
      );
    if (prefix.byteLength === bytes.byteLength)
      completeClaim = retainedFile.file;
  }
  const claim =
    completeClaim ??
    store.write(directory, leaf, {
      requestId,
      attemptId,
      path: intent.binding.destinationPath.join("/"),
      bytes,
    });
  const file = store.openFile(directory, leaf, claim, "read-write");
  const modified = signedTime(intent.binding.sourceMtimeNs);
  nativeEffect(
    setter({
      interval: store.mutating(),
      file,
      expectedObject: claim.object,
      seconds: String(modified.seconds),
      nanoseconds: Number(modified.nanoseconds),
    }),
  );
  nativeEffect(
    store.native.syncFile({ interval: store.mutating(), file }),
    "durability-unavailable",
  );
  store.syncDirectory(directory);
  store.syncDirectory(subtree.handle);
  store.syncDirectory(staging);
  requireStageFile(store, directory, leaf, claim, intent);
  nativeValue(requireMembers({ parent: directory, members: [file] }));
  nativeValue(requireMembers({ parent: subtree.handle, members: [directory] }));
  requireNamedPlacementScaffold(store, candidate);
  const directoryClaim = store
    .mixedRecords()
    .findKind(
      "directory-claimed",
      (row) => row.requestId === requestId && row.attemptId === attemptId,
    );
  const fileClaim = store
    .mixedRecords()
    .findKind(
      "file-claimed",
      (row) => row.requestId === requestId && row.attemptId === attemptId,
    );
  if (!directoryClaim || !fileClaim)
    recover(
      "uncertain-claim",
      "Named placement stage lacks physical claims.",
      requestId,
    );
  const ready = {
    schemaVersion: 3,
    kind: "native-named-placement-ready",
    intentSha256: digest(intent),
    stageReservationSha256: digest(subtree.reservation),
    stageClaimSha256: digest(subtree.claim),
    directoryClaimSha256: digest(directoryClaim),
    fileClaimSha256: digest(fileClaim),
  } satisfies NamedPlacementReady;
  store.append(ready);
  return ready;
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
  const [top, middle, leaf] = stage.path;
  const candidate = openCandidate(store, candidateId);
  const staging = catalogDirectory(store, "staging");
  const requireMembers = store.native.requireExactDirectoryMembers;
  if (!requireMembers)
    refuse(
      "unsupported-host",
      "The guarded named placement profile is unavailable.",
    );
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
  let subtree: DirectoryHandle;
  if (final.kind === "present") {
    if (
      !priorPromotion ||
      former.kind !== "absent" ||
      !sameObject(final.observation.object, stage.root.object)
    )
      refuse("unowned-output", "The final named placement cannot be adopted.");
    subtree = store.openDirectory(candidate.root, top, stage.root);
    requireNamedPlacementScaffold(store, candidate, subtree);
  } else {
    requireNamedPlacementScaffold(store, candidate);
    subtree = store.openDirectory(staging, stage.stageName, stage.stage);
  }
  const directory = store.openDirectory(subtree, middle, stage.directory);
  const file = requireStageFile(store, directory, leaf, stage.file, intent);
  nativeValue(requireMembers({ parent: subtree, members: [directory] }));
  nativeValue(requireMembers({ parent: directory, members: [file] }));
  store.promote({
    requestId,
    attemptId: stage.stageName,
    sourceParent: staging,
    sourceName: stage.stageName,
    claim: stage.stage,
    destinationParent: candidate.root,
    destinationName: top,
  });
  nativeEffect(
    store.native.syncFile({ interval: store.mutating(), file }),
    "durability-unavailable",
  );
  store.syncDirectory(directory);
  store.syncDirectory(subtree);
  store.syncDirectory(staging);
  store.syncDirectory(candidate.root);
  requireNamedPlacementScaffold(store, candidate, subtree);
  requireStageFile(store, directory, leaf, stage.file, intent);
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
    ...readSettledNamedPlacement(store, {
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
  | { kind: "retry"; requestId: string; context: RuntimeContext };

type PlacementExecution = Omit<
  ReturnType<typeof readSettledNamedPlacement>,
  "effects"
> & { effects: readonly string[]; replayed: boolean };

function executeNamedPlacement(request: PlacementRequest) {
  const requestId =
    request.kind === "fresh"
      ? request.preparation.requestId
      : request.requestId;
  const context =
    request.kind === "fresh" ? request.preparation.context : request.context;
  let current: ReturnType<typeof currentNamedPlacementInput> | undefined;
  let approved: NamedPlacementIntent | undefined;
  function checkRetained(store: PublicationStore) {
    const prior = namedPlacementRecord(store, requestId);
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
  return withPublicationOwner<PlacementExecution>({
    mutate: true,
    existingOnly: true,
    family: "named-placement",
    requestId,
    context,
    completed(store) {
      const prior = checkRetained(store);
      if (prior?.settled)
        return {
          ...readSettledNamedPlacement(store, {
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
      const input = currentNamedPlacementInput(
        store,
        release,
        approved,
        context,
      );
      current = input;
      const size = approved.binding.body.byteLength;
      const requiredLedgerBytes =
        128 * 1024 +
        (prior ? 0 : store.preflightRecord(approved).byteLength + 1);
      store.requireAppendCapacity(requiredLedgerBytes, 24);
      store.withReadHandles(() => {
        const candidate = openCandidate(store, input.target.candidateId);
        const headroom = nativeValue(
          store.native.acquisitionHeadroomSync({
            owner: store.anchor,
            destination: candidate.root,
            ledger: store.ledger,
            additionalDescriptors: 48,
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
      if (!prior) store.append(approved);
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
) {
  const approval = readNamedPlacementRecord(input.approvalBytes);
  if (approval.kind !== "native-named-placement-intent")
    refuse(
      "invalid-controls",
      "An exact named placement approval is required.",
    );
  return executeNamedPlacement({
    kind: "fresh",
    approval,
    preparation: {
      ...input,
      template: new Uint8Array(input.template),
      templateAcceptance: new Uint8Array(input.templateAcceptance),
      context: { exclusionPaths: [...input.context.exclusionPaths] },
    },
  });
}

export function retryNamedPlacement(
  requestId: string,
  context: RuntimeContext,
) {
  return executeNamedPlacement({
    kind: "retry",
    requestId,
    context: { exclusionPaths: [...context.exclusionPaths] },
  });
}

export function inspectNamedPlacement(
  input: { requestId: string; expectedSettlementSha256: string },
  context: RuntimeContext,
) {
  return withPublicationOwner({
    mutate: false,
    context: { exclusionPaths: [...context.exclusionPaths] },
    run(store) {
      return readSettledNamedPlacement(store, input);
    },
  });
}
