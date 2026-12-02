import { createPublicKey } from "node:crypto";
import { digest } from "./codec.js";
import { recover } from "./failure.js";
import type {
  NamedPlacementIntent,
  NamedPlacementReady,
  NamedPlacementSettled,
} from "./generated/native-named-placement-3.js";
import {
  matchNamedPlacementRetainedClaims,
  matchNamedPlacementStageClaims,
  type NamedPlacementStageClaims,
  readNamedPlacementOperation,
  verifyNamedPlacementApproval,
} from "./native-named-placement-contract.js";
import type { MixedRecord } from "./schema.js";
import type { PublicationStore } from "./store.js";

function corrupt(message: string): never {
  recover("journal-recovery-required", message);
}

function hasKind<Kind extends MixedRecord["kind"]>(
  row: MixedRecord | undefined,
  kind: Kind,
): row is Extract<MixedRecord, { kind: Kind }> {
  return row?.kind === kind;
}

function record<Kind extends MixedRecord["kind"]>(
  store: PublicationStore,
  sha: string,
  kind: Kind,
) {
  const row = store.recordByDigest(sha);
  if (!hasKind(row, kind))
    corrupt("Named placement has no exact retained predecessor.");
  return { row, index: store.recordPosition(row) };
}

export function retainedNamedPlacementStage(
  store: PublicationStore,
  ready: NamedPlacementReady,
): NamedPlacementStageClaims {
  const intent = record(
    store,
    ready.intentSha256,
    "native-named-placement-intent",
  );
  const target = record(
    store,
    intent.row.binding.destinationAdmissionSha256,
    "generated-candidate-admitted",
  );
  const namespace = store
    .mixedRecords()
    .findKind("namespace-claimed", () => true);
  if (!namespace) corrupt("Named placement has no retained namespace.");
  const staging = store
    .mixedRecords()
    .findKind(
      "directory-claimed",
      (row) =>
        row.directory.location.rawNameBase64 ===
          Buffer.from("staging").toString("base64") &&
        digest(row.directory.location.parent) ===
          digest(namespace.namespace.object),
    );
  if (!staging || store.recordPosition(staging) >= intent.index)
    corrupt("Named placement has no preceding staging claim.");
  return {
    intent,
    ready: { row: ready, index: store.recordPosition(ready) },
    reservation: record(store, ready.stageReservationSha256, "stage-reserved"),
    stage: record(store, ready.stageClaimSha256, "stage-claimed"),
    directory: record(store, ready.directoryClaimSha256, "directory-claimed"),
    file: record(store, ready.fileClaimSha256, "file-claimed"),
    destinationRoot: target.row.root,
    stagingRoot: staging.directory,
  };
}

export function retainedNamedPlacementSettlement(
  store: PublicationStore,
  settled: NamedPlacementSettled,
) {
  const ready = record(
    store,
    settled.readySha256,
    "native-named-placement-ready",
  );
  const staged = retainedNamedPlacementStage(store, ready.row);
  const claims = matchNamedPlacementRetainedClaims({
    ...staged,
    promotion: record(store, settled.promotionIntentSha256, "promotion-intent"),
    observed: record(
      store,
      settled.promotionObservedSha256,
      "promotion-observed",
    ),
    settled: { row: settled, index: store.recordPosition(settled) },
  });
  if (claims.kind === "refused")
    corrupt(
      "Named placement completion differs from its retained physical claims.",
    );
  return { intent: staged.intent.row, claims };
}

export function validateNamedPlacementHistory(store: PublicationStore) {
  let selectedRegistration: { digest: string; pin?: string } | undefined;
  let namespaceDigest: string | undefined;
  let ledgerDigest: string | undefined;
  const destinations = new Set<string>();
  const staged = new Set<string>();
  const completed = new Set<string>();
  for (const row of store.mixedRecords()) {
    if (row.kind === "namespace-claimed") {
      namespaceDigest = digest(row.namespace);
      ledgerDigest = digest(row.ledger);
    } else if (row.kind === "native-host-deployment-settled") {
      const owner = record(
        store,
        row.intentDigest,
        "native-host-deployment-intent",
      );
      const pin = owner.row.registration.namedPlacementApprovalSpkiHex;
      selectedRegistration = {
        digest: row.registration.sha256,
        ...(pin === undefined ? {} : { pin }),
      };
    } else if (row.kind === "native-named-placement-intent") {
      const { binding } = row;
      const { authority } = binding;
      const source = record(
        store,
        binding.sourceAdmissionSha256,
        "native-source-admitted",
      );
      const target = record(
        store,
        binding.destinationAdmissionSha256,
        "generated-candidate-admitted",
      );
      const index = store.recordPosition(row);
      const slot = `${binding.destinationAdmissionSha256}:${binding.destinationPath[0]}`;
      if (
        !selectedRegistration?.pin ||
        authority.registrationSha256 !== selectedRegistration.digest ||
        authority.hostSha256 !== digest(store.anchor.host) ||
        authority.ledgerClaimSha256 !== ledgerDigest ||
        authority.namespaceClaimSha256 !== namespaceDigest ||
        source.index >= index ||
        target.index >= index ||
        source.row.receipt.sha256 !== binding.sourceReceiptSha256 ||
        digest(target.row.root) !== binding.destinationRootClaimSha256 ||
        destinations.has(slot)
      )
        corrupt(
          "Named placement intent has different owner, source, or destination authority.",
        );
      const key = createPublicKey({
        key: Buffer.from(selectedRegistration.pin, "hex"),
        type: "spki",
        format: "der",
      });
      if (
        !verifyNamedPlacementApproval({
          intent: row,
          expected: binding,
          installedApprovalKey: key,
        })
      )
        corrupt("Named placement intent lacks its installed signature.");
      try {
        readNamedPlacementOperation(row);
      } catch {
        corrupt(
          "Named placement intent has different retained operation bytes.",
        );
      }
      destinations.add(slot);
    } else if (row.kind === "native-named-placement-ready") {
      if (
        staged.has(row.intentSha256) ||
        matchNamedPlacementStageClaims(retainedNamedPlacementStage(store, row))
          .kind === "refused"
      )
        corrupt("Named placement ready row lacks its ordered stage claims.");
      staged.add(row.intentSha256);
    } else if (row.kind === "native-named-placement-settled") {
      if (completed.has(row.readySha256))
        corrupt("Named placement readiness was settled twice.");
      retainedNamedPlacementSettlement(store, row);
      completed.add(row.readySha256);
    }
  }
}

export function namedPlacementRecord(
  store: PublicationStore,
  requestId: string,
) {
  const intent: NamedPlacementIntent | undefined = store
    .mixedRecords()
    .findKind(
      "native-named-placement-intent",
      ({ binding }) => binding.requestId === requestId,
    );
  if (!intent) return undefined;
  const ready = store
    .mixedRecords()
    .findKind(
      "native-named-placement-ready",
      (row) => row.intentSha256 === digest(intent),
    );
  const settled =
    ready &&
    store
      .mixedRecords()
      .findKind(
        "native-named-placement-settled",
        (row) => row.readySha256 === digest(ready),
      );
  return { intent, ready, settled };
}
