import { isRecord } from "../conformance/value-shape.js";
import { decodeIdentity } from "./bundle.js";
import {
  bootstrapCatalog,
  candidateBinding,
  catalogDirectory,
  completedCandidate,
  createCandidate,
  openCandidate,
  summary,
} from "./candidate.js";
import { canonicalBase64, digest, sha256 } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  ExternalCatalogLock,
  PublicationNative,
} from "./native-contract.js";
import { PlanningAllocation } from "./native-source-framing.js";
import { readInstalledSource } from "./native-source-policy.js";
import { nativeIntent, readVerifiedAdmission } from "./native-source-reader.js";
import { withEnrolledGenesisOwner } from "./owner.js";
import { currentHead } from "./publication-reader.js";
import { validateCreateInput } from "./schema.js";
import { nativeValue, type PublicationStore, sameObject } from "./store.js";

const catalogDirectories = ["staging", "candidates", "requests", "receipts"];
const sha = /^[a-f0-9]{64}$/u;

function requireOwnedTarget(
  store: PublicationStore,
  requestId: string,
  candidateId: string,
) {
  for (const name of catalogDirectories) {
    const observed = nativeValue(
      store.native.observeAt(store.namespace, store.name(name)),
    );
    const claim = store.directoryClaim(store.namespace, name);
    if (observed.kind === "absent") {
      if (!claim) continue;
      refuse(
        "root-replaced",
        "The claimed generated catalog directory is missing.",
      );
    }
    if (!claim || !sameObject(claim.object, observed.observation.object))
      refuse("unowned-output", "Generated catalog directory is unclaimed.");
  }
  if (!store.directoryClaim(store.namespace, "candidates")) return;
  const parent = catalogDirectory(store, "candidates");
  const observed = nativeValue(
    store.native.observeAt(parent, store.name(candidateId)),
  );
  if (observed.kind === "absent") return;
  const location = digest(store.location(parent, candidateId));
  const rows = store.records();
  const claim = rows.find(
    (row) =>
      row.kind === "stage-claimed" &&
      row.requestId === requestId &&
      row.purpose === "candidate" &&
      digest(row.finalLocation) === location &&
      sameObject(row.stage.object, observed.observation.object),
  );
  if (
    claim?.kind !== "stage-claimed" ||
    !rows.some(
      (row) =>
        row.kind === "promotion-intent" &&
        row.requestId === requestId &&
        row.attemptId === claim.attemptId &&
        digest(row.source) === digest(claim.stage) &&
        digest(row.destination) === location,
    )
  )
    refuse(
      "unowned-output",
      "Generated candidate is occupied without its exact claim.",
    );
}

function inspectScaffold(store: PublicationStore, candidateId: string) {
  const candidate = openCandidate(store, candidateId);
  if (currentHead(store, candidate).kind !== "absent")
    refuse("stale-head", "Generated candidate already has a selected head.");
  const exact = store.native.requireExactDirectoryMembers;
  if (!exact)
    refuse("unsupported-host", "Native scaffold observation unavailable.");
  for (const [parent, members] of [
    [candidate.root, [candidate.admin, candidate.internal]],
    [candidate.internal, [candidate.generations, candidate.retained]],
    [candidate.admin, []],
    [candidate.generations, []],
    [candidate.retained, []],
  ] as const)
    nativeValue(exact({ parent, members }));
  return {
    candidate: summary(candidate.admission),
    destinationAdmissionSha256: store.recordDigest(candidate.admission),
    root: candidate.admission.root,
  };
}

export async function runEnrolledGeneratedCandidate(input: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  enrollment: Record<string, unknown>;
  action: "plan" | "create" | "inspect";
}) {
  const { enrollment, releaseDigest, action } = input;
  const {
    genesis,
    registrationDigest,
    policyGenerationSha256,
    nativeLedgerEvents,
  } = enrollment;
  if (
    !isRecord(genesis) ||
    typeof genesis.requestId !== "string" ||
    typeof genesis.identityBase64 !== "string" ||
    !canonicalBase64(genesis.identityBase64) ||
    !validateCreateInput({
      requestId: genesis.requestId,
      identityBytesBase64: genesis.identityBase64,
    }) ||
    typeof genesis.sourceCandidateId !== "string" ||
    !/^native-[a-f0-9]{64}$/u.test(genesis.sourceCandidateId) ||
    typeof genesis.sourceAdmissionSha256 !== "string" ||
    !sha.test(genesis.sourceAdmissionSha256) ||
    typeof genesis.sourceReceiptSha256 !== "string" ||
    !sha.test(genesis.sourceReceiptSha256) ||
    typeof registrationDigest !== "string" ||
    !sha.test(registrationDigest) ||
    typeof policyGenerationSha256 !== "string" ||
    !sha.test(policyGenerationSha256) ||
    typeof nativeLedgerEvents !== "number" ||
    !Number.isSafeInteger(nativeLedgerEvents) ||
    nativeLedgerEvents < 1
  )
    throw new Error("invalid-enrollment");
  const {
    requestId,
    sourceCandidateId,
    sourceAdmissionSha256,
    sourceReceiptSha256,
  } = genesis;
  const identityBytes = Buffer.from(genesis.identityBase64, "base64");
  decodeIdentity(identityBytes);
  const request = { requestId, identityBytes, releaseDigest };
  const createDigest = digest(candidateBinding(request));
  const candidateId = `candidate-${createDigest}`;
  const rawName = Buffer.from(candidateId).toString("base64");
  const prefixEvents = nativeLedgerEvents;

  function validateScope(store: PublicationStore) {
    const namespace = store
      .records()
      .find((row) => row.kind === "namespace-claimed");
    let position = 0;
    for (const row of store.mixedRecords()) {
      if (++position <= prefixEvents) continue;
      if (
        (row.kind === "candidate-reserved" &&
          row.candidateId === candidateId &&
          digest(row.binding) === createDigest) ||
        (row.kind === "generated-candidate-admitted" &&
          row.candidateId === candidateId &&
          row.createBindingDigest === createDigest) ||
        (row.kind === "directory-claimed" &&
          row.requestId === "bootstrap" &&
          row.attemptId === "bootstrap" &&
          namespace?.kind === "namespace-claimed" &&
          sameObject(
            row.directory.location.parent,
            namespace.namespace.object,
          ) &&
          catalogDirectories.includes(
            Buffer.from(
              row.directory.location.rawNameBase64,
              "base64",
            ).toString(),
          ))
      )
        continue;
      if (
        row.schemaVersion === 1 &&
        "requestId" in row &&
        row.requestId === requestId
      ) {
        if (row.kind === "directory-claimed" || row.kind === "orphan-attempt")
          continue;
        if (
          (row.kind === "stage-reserved" || row.kind === "stage-claimed") &&
          row.purpose === "candidate" &&
          row.finalLocation.rawNameBase64 === rawName
        )
          continue;
        if (
          row.kind === "promotion-intent" &&
          row.destination.rawNameBase64 === rawName
        )
          continue;
        if (
          row.kind === "promotion-observed" &&
          row.to.rawNameBase64 === rawName
        )
          continue;
      }
      refuse(
        "unsafe-namespace",
        "An unrelated effect follows the sealed native source prefix.",
      );
    }
    if (position < prefixEvents)
      refuse(
        "unsafe-namespace",
        "The complete native source ledger prefix is absent.",
      );
  }

  function requireSource(store: PublicationStore) {
    store.withReadHandles(() => {
      const intent = nativeIntent(store, { candidateId: sourceCandidateId });
      if (
        !intent ||
        intent.source.deploymentDigest !== registrationDigest ||
        intent.source.policyGenerationDigest !== policyGenerationSha256
      )
        refuse(
          "root-replaced",
          "The fixed native source policy binding differs.",
        );
      const selected = readInstalledSource(store, intent.source.sourceKey, []);
      if (
        selected.registration.sha256 !== registrationDigest ||
        selected.generation.sha256 !== policyGenerationSha256 ||
        selected.exclusionsDigest !== intent.source.exclusionsDigest
      )
        refuse("root-replaced", "The selected native source policy changed.");
      const admitted = readVerifiedAdmission(
        store,
        intent,
        new PlanningAllocation(),
        sourceReceiptSha256,
      );
      if (
        !admitted ||
        store.recordDigest(admitted.admission) !== sourceAdmissionSha256
      )
        refuse("root-replaced", "The claimed native source admission differs.");
    });
  }

  const owner = {
    ...input,
    validateScope,
  };
  const common = {
    requestId,
    requestKind: "candidate-reserved" as const,
    context: { exclusionPaths: [] },
  };
  if (action === "create") {
    return withEnrolledGenesisOwner(
      {
        ...common,
        mutate: true,
        completed(store) {
          requireSource(store);
          requireOwnedTarget(store, requestId, candidateId);
          const prior = completedCandidate(store, request);
          return prior
            ? {
                kind: "created" as const,
                ...inspectScaffold(store, candidateId),
                replayed: true,
              }
            : undefined;
        },
        run(store) {
          bootstrapCatalog(store);
          createCandidate(store, request);
          return {
            kind: "created" as const,
            ...inspectScaffold(store, candidateId),
            replayed: false,
          };
        },
      },
      owner,
    );
  }
  return withEnrolledGenesisOwner(
    {
      ...common,
      mutate: false,
      run(store) {
        requireSource(store);
        requireOwnedTarget(store, requestId, candidateId);
        const prior = completedCandidate(store, request);
        if (action === "inspect")
          return prior
            ? {
                kind: "empty" as const,
                ...inspectScaffold(store, candidateId),
                effects: [],
              }
            : { kind: "absent" as const, candidateId, effects: [] };
        return {
          kind: "enrolled-generated-candidate-planned" as const,
          requestId,
          candidateId,
          sourceCandidateId,
          sourceAdmissionSha256,
          sourceReceiptSha256,
          releaseDigest,
          identitySha256: sha256(identityBytes),
          scope: prior ? "owned-empty-candidate" : "no-completed-candidate",
          effects: [],
        };
      },
    },
    owner,
  );
}
