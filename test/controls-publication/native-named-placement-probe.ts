import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { NamedPlacementBinding } from "../../src/controls-publication/generated/native-named-placement-3.js";
import type { PublicationStore } from "../../src/controls-publication/store.js";

const [runtime, candidateId, action, encodedProof] = process.argv.slice(2);
assert.ok(runtime && candidateId);
const requestedCandidate = candidateId;
const load = (name: string) => import(pathToFileURL(join(runtime, name)).href);
const {
  loadPublicationNative,
}: typeof import("../../src/controls-publication/native/index.js") =
  await load("native/index.js");
const native = loadPublicationNative();
assert.equal(native.kind, "ok");
if (native.kind !== "ok") throw new Error("Missing synthetic addon.");
assert.ok("buildKind" in native.value && native.value.buildKind === "fixture");
const {
  withPublicationOwner,
}: typeof import("../../src/controls-publication/owner.js") =
  await load("owner.js");
const {
  nativeValue,
}: typeof import("../../src/controls-publication/store.js") =
  await load("store.js");
const {
  openCandidate,
  catalogDirectory,
}: typeof import("../../src/controls-publication/candidate.js") =
  await load("candidate.js");
const {
  digest,
  encodePublication,
  freezeBytes,
  sha256,
}: typeof import("../../src/controls-publication/codec.js") =
  await load("codec.js");
const {
  matchNamedPlacementRetainedClaims,
  readNamedPlacementRecord,
  recheckNamedPlacementSubtree,
  verifyNamedPlacementApproval,
}: typeof import("../../src/controls-publication/native-named-placement-contract.js") =
  await load("native-named-placement-contract.js");

const path = [
  "Coursework",
  "Tutorials",
  "Worked example.pdf",
] satisfies NamedPlacementBinding["destinationPath"];
const bytes = Buffer.alloc(346_171, 7);
const requestId = "named-placement";
const synthetic = sha256(Buffer.from("synthetic prerequisite"));
const packet = freezeBytes(Buffer.from("synthetic packet"));
const context = { exclusionPaths: [] };

function binding(
  store: PublicationStore,
  release: string,
  keySha256: string,
): NamedPlacementBinding {
  const candidate = openCandidate(store, requestedCandidate);
  return {
    encoding: "academic-os-named-artifact-placement-approval/1",
    requestId,
    authority: {
      hostSha256: digest(store.anchor.host),
      ledgerClaimSha256: digest(store.ledgerClaim),
      namespaceClaimSha256: digest(store.namespaceClaim.namespace),
      registrationSha256: synthetic,
      preservationPolicySha256: synthetic,
      approvalKeySha256: keySha256,
      writerReleaseSha256: release,
    },
    templateAcceptanceSha256: synthetic,
    packet: { byteLength: packet.byteLength, byteSha256: packet.byteSha256 },
    planSha256: synthetic,
    operationOrdinal: 48,
    operationSha256: synthetic,
    sourceAdmissionSha256: synthetic,
    sourceReceiptSha256: synthetic,
    sourceManifestSha256: synthetic,
    sourceMemberOrdinal: 49,
    sourceMemberSha256: synthetic,
    sourceMtimeNs: "0",
    destinationAdmissionSha256: digest(candidate.admission),
    destinationRootClaimSha256: digest(candidate.admission.root),
    destinationPath: path,
    destinationExpectation: "unselected-top-level-slot-absent",
    body: { byteLength: bytes.byteLength, byteSha256: sha256(bytes) },
  };
}

function readback(
  store: PublicationStore,
  release: string,
  proof: {
    key: string;
    evidence: readonly [unknown, unknown, unknown];
  },
) {
  const [intent, ready, settled] = proof.evidence.map((value) =>
    readNamedPlacementRecord(encodePublication(value)),
  );
  assert.equal(intent?.kind, "native-named-placement-intent");
  assert.equal(ready?.kind, "native-named-placement-ready");
  assert.equal(settled?.kind, "native-named-placement-settled");
  const encodedKey = Buffer.from(proof.key, "base64");
  assert.equal(
    verifyNamedPlacementApproval({
      intent,
      expected: binding(store, release, sha256(encodedKey)),
      installedApprovalKey: createPublicKey({
        key: encodedKey,
        type: "spki",
        format: "der",
      }),
    }),
    true,
  );

  const reservation = store.recordByDigest(ready.stageReservationSha256);
  const stage = store.recordByDigest(ready.stageClaimSha256);
  assert.ok("directoryClaimSha256" in ready);
  const directory = store.recordByDigest(ready.directoryClaimSha256);
  const file = store.recordByDigest(ready.fileClaimSha256);
  const promotion = store.recordByDigest(settled.promotionIntentSha256);
  const observed = store.recordByDigest(settled.promotionObservedSha256);
  assert.equal(reservation?.kind, "stage-reserved");
  assert.equal(stage?.kind, "stage-claimed");
  assert.equal(directory?.kind, "directory-claimed");
  assert.equal(file?.kind, "file-claimed");
  assert.equal(promotion?.kind, "promotion-intent");
  assert.equal(observed?.kind, "promotion-observed");
  const known = (
    row:
      | typeof reservation
      | typeof stage
      | typeof directory
      | typeof file
      | typeof promotion
      | typeof observed,
  ) => store.recordPosition(row) * 2 + 2;
  const candidate = openCandidate(store, requestedCandidate);
  const staging = catalogDirectory(store, "staging");
  const stagingRoot = store.directoryClaim(store.namespace, "staging");
  assert.ok(stagingRoot);
  assert.deepEqual(store.observation(staging).object, stagingRoot.object);
  // The v3 positions are modeled. The ordinary v1 rows are genuinely retained.
  const retained = {
    intent: { index: 0, row: intent },
    reservation: { index: known(reservation), row: reservation },
    stage: { index: known(stage), row: stage },
    members: [
      {
        directories: [{ index: known(directory), row: directory }],
        file: { index: known(file), row: file },
      },
    ],
    ready: { index: known(file) + 1, row: ready },
    promotion: { index: known(promotion), row: promotion },
    observed: { index: known(observed), row: observed },
    settled: { index: known(observed) + 1, row: settled },
    destinationRoot: candidate.admission.root,
    stagingRoot,
  };
  assert.equal(
    matchNamedPlacementRetainedClaims({
      ...retained,
      ready: { ...retained.ready, index: known(promotion) },
    }).kind,
    "refused",
  );
  const matched = matchNamedPlacementRetainedClaims(retained);
  assert.equal(matched.kind, "matched-named-placement-history");
  const readback = recheckNamedPlacementSubtree(store, matched);
  const [fileReadback] = readback.files;
  assert.ok(fileReadback);
  return {
    kind: "named-placement-file-readback",
    candidateId: readback.candidateId,
    ...fileReadback,
    effects: [],
  };
}

if (action === "prepare-fixture") {
  const proof = await withPublicationOwner({
    mutate: true,
    context,
    run(store, release) {
      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      const key = publicKey.export({ type: "spki", format: "der" });
      const approved = binding(store, release, sha256(key));
      const intent = {
        schemaVersion: 3,
        kind: "native-named-placement-intent",
        binding: approved,
        packet,
        signatureBase64: sign(
          null,
          encodePublication(approved),
          privateKey,
        ).toString("base64"),
      } as const;
      assert.equal(
        verifyNamedPlacementApproval({
          intent,
          expected: approved,
          installedApprovalKey: publicKey,
        }),
        true,
      );
      const candidate = openCandidate(store, candidateId);
      assert.equal(
        nativeValue(store.native.observeAt(candidate.root, store.name(path[0])))
          .kind,
        "absent",
      );
      const staging = catalogDirectory(store, "staging");
      const subtree = store.stage({
        requestId,
        purpose: "named-placement",
        staging,
        finalParent: candidate.root,
        finalName: path[0],
      });
      const { attemptId } = subtree.claim;
      const directory = store.directory(
        subtree.handle,
        path[1],
        requestId,
        attemptId,
      );
      const leafClaim = store.write(directory, path[2], {
        requestId,
        attemptId,
        path: path.join("/"),
        bytes,
      });
      const setter = store.native.setNamedPlacementTime;
      assert.ok(setter);
      const leaf = store.openFile(directory, path[2], leafClaim, "read-write");
      nativeValue(
        setter({
          interval: store.mutating(),
          file: leaf,
          expectedObject: leafClaim.object,
          seconds: "0",
          nanoseconds: 0,
        }),
      );
      nativeValue(
        store.native.syncFile({ interval: store.mutating(), file: leaf }),
      );
      const directoryRow = store
        .mixedRecords()
        .findKind(
          "directory-claimed",
          (row) => row.requestId === requestId && row.attemptId === attemptId,
        );
      const fileRow = store
        .mixedRecords()
        .findKind(
          "file-claimed",
          (row) => row.requestId === requestId && row.attemptId === attemptId,
        );
      assert.ok(directoryRow && fileRow);
      const ready = {
        schemaVersion: 3,
        kind: "native-named-placement-ready",
        intentSha256: digest(intent),
        stageReservationSha256: digest(subtree.reservation),
        stageClaimSha256: digest(subtree.claim),
        directoryClaimSha256: digest(directoryRow),
        fileClaimSha256: digest(fileRow),
      } as const;
      store.promote({
        requestId,
        attemptId,
        sourceParent: staging,
        sourceName: attemptId,
        claim: subtree.claim.stage,
        destinationParent: candidate.root,
        destinationName: path[0],
      });
      const promotion = store
        .mixedRecords()
        .findKind(
          "promotion-intent",
          (row) => row.requestId === requestId && row.attemptId === attemptId,
        );
      const observed = store
        .mixedRecords()
        .findKind(
          "promotion-observed",
          (row) => row.requestId === requestId && row.attemptId === attemptId,
        );
      assert.ok(promotion && observed);
      const settled = {
        schemaVersion: 3,
        kind: "native-named-placement-settled",
        readySha256: digest(ready),
        promotionIntentSha256: digest(promotion),
        promotionObservedSha256: digest(observed),
      };
      const evidence = [intent, ready, settled] as const;
      const retained = { key: key.toString("base64"), evidence };
      return {
        kind: "synthetic-named-placement-claims",
        ...retained,
        observation: readback(store, release, retained),
      };
    },
  });
  process.stdout.write(JSON.stringify(proof));
} else if (action === "verify-bounded-width") {
  const proof = await withPublicationOwner({
    mutate: true,
    context,
    run(store) {
      const candidate = openCandidate(store, requestedCandidate);
      const staging = catalogDirectory(store, "staging");
      const subtree = store.stage({
        requestId: "wide-readback",
        purpose: "named-placement",
        staging,
        finalParent: candidate.root,
        finalName: "Wide Fixture",
      });
      const children = Array.from({ length: 48 }, (_, index) =>
        store.withReadHandles(() => {
          const label = `entry-${index}`;
          const child = store.directory(
            subtree.handle,
            label,
            "wide-readback",
            subtree.claim.attemptId,
          );
          return {
            name: store.name(label),
            object: store.observation(child).object,
          };
        }),
      );
      const verify = store.native.requireNamedPlacementChildren;
      assert.ok(verify);
      nativeValue(verify({ parent: subtree.handle, children }));
      const incomplete = verify({
        parent: subtree.handle,
        children: children.slice(1),
      });
      assert.equal(incomplete.kind, "native-failure");
      if (incomplete.kind === "native-failure")
        assert.equal(incomplete.code, "identity-changed");
      return {
        kind: "bounded-width-observed",
        children: children.length,
        stagingOnly: true,
      };
    },
  });
  process.stdout.write(JSON.stringify(proof));
} else {
  assert.equal(action, "reread-fixture");
  assert.ok(encodedProof);
  const probe = await withPublicationOwner({
    mutate: false,
    context,
    run(store, release) {
      return readback(store, release, JSON.parse(encodedProof));
    },
  });
  process.stdout.write(JSON.stringify(probe));
}
