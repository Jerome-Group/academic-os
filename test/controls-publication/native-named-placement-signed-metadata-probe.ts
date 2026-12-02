import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { PublicationStore } from "../../src/controls-publication/store.js";

const [runtime, approvalPath, action] = process.argv.slice(2);
assert.ok(runtime && approvalPath);
assert.ok(
  action === undefined ||
    action === "seed" ||
    action === "mirror" ||
    action === "observe" ||
    action === "claim" ||
    action === "stage",
);
const load = (name: string) => import(pathToFileURL(join(runtime, name)).href);
const {
  loadPublicationNative,
}: typeof import("../../src/controls-publication/native/index.js") =
  await load("native/index.js");
const native = loadPublicationNative();
assert.equal(native.kind, "ok");
if (native.kind !== "ok")
  assert.fail("Private metadata fixture is unavailable.");
assert.ok("buildKind" in native.value && native.value.buildKind === "fixture");

const {
  withPublicationOwner,
}: typeof import("../../src/controls-publication/owner.js") =
  await load("owner.js");
const {
  digest,
  sha256,
}: typeof import("../../src/controls-publication/codec.js") =
  await load("codec.js");
const {
  PublicationFailure,
  refuse,
}: typeof import("../../src/controls-publication/failure.js") =
  await load("failure.js");
const {
  readNamedPlacementRecord,
  readNamedPlacementOperations,
  verifyNamedPlacementApproval,
}: typeof import("../../src/controls-publication/native-named-placement-contract.js") =
  await load("native-named-placement-contract.js");
const {
  readNamedPlacementSourceMetadata,
}: typeof import("../../src/controls-publication/native-named-placement-source-metadata.js") =
  await load("native-named-placement-source-metadata.js");
const {
  readInstalledNamedPlacementSigner,
}: typeof import("../../src/controls-publication/native-source-policy.js") =
  await load("native-source-policy.js");
const record = readNamedPlacementRecord(await readFile(approvalPath));
assert.equal(record.kind, "native-named-placement-intent");
const intent = record;
const { binding } = intent;
assert.equal(
  binding.encoding,
  "academic-os-named-artifact-placement-approval/3",
);

function verify(store: PublicationStore, release: string) {
  const signer = readInstalledNamedPlacementSigner(store, []);
  const { authority } = binding;
  assert.equal(authority.registrationSha256, signer.registrationSha256);
  assert.equal(authority.approvalKeySha256, signer.approvalKeySha256);
  assert.equal(authority.hostSha256, digest(store.anchor.host));
  assert.equal(authority.ledgerClaimSha256, digest(store.ledgerClaim));
  assert.equal(
    authority.namespaceClaimSha256,
    digest(store.namespaceClaim.namespace),
  );
  assert.equal(authority.writerReleaseSha256, release);
  assert(
    verifyNamedPlacementApproval({
      intent,
      expected: intent.binding,
      installedApprovalKey: signer.key,
    }),
  );
  assert.throws(
    () => store.preflightRecord(intent),
    (error) =>
      error instanceof PublicationFailure &&
      error.result.code === "unsupported-effect",
  );
  assert.equal(store.recordByDigest(digest(intent)), undefined);
  return readNamedPlacementSourceMetadata(store, intent);
}

async function stagePair() {
  assert.equal(
    binding.encoding,
    "academic-os-named-artifact-placement-approval/3",
  );
  const paired = binding;
  assert.equal(binding.members.length, 1);
  const [member] = binding.members;
  assert.ok(member && member.sourceMetadata.kind === "quarantine-and-last-use");
  const attributes = member.sourceMetadata;
  assert.deepEqual(member.destinationPath, [binding.destinationTop]);
  const [copy] = readNamedPlacementOperations(intent);
  assert.ok(copy);
  const stageRequestId = digest(intent);
  assert.notEqual(stageRequestId, paired.requestId);
  const createsStage = action === "seed" || action === "claim";
  const {
    catalogDirectory,
    openCandidate,
  }: typeof import("../../src/controls-publication/candidate.js") =
    await load("candidate.js");
  const {
    requireNamedPlacementScaffold,
  }: typeof import("../../src/controls-publication/native-named-placement-preparation.js") =
    await load("native-named-placement-preparation.js");
  const {
    withOwnedNamedPlacementMembers,
  }: typeof import("../../src/controls-publication/native-source-reader.js") =
    await load("native-source-reader.js");
  const {
    placementSourceLocations,
  }: typeof import("../../src/controls-publication/native-named-placement-members.js") =
    await load("native-named-placement-members.js");
  const {
    signedTime,
  }: typeof import("../../src/controls-publication/native-source-framing.js") =
    await load("native-source-framing.js");
  const {
    nativeEffect,
    nativeValue,
    sameLocation,
    sameObject,
  }: typeof import("../../src/controls-publication/store.js") =
    await load("store.js");
  const {
    requestIdentity,
  }: typeof import("../../src/controls-publication/native-policy-history.js") =
    await load("native-policy-history.js");

  function inspect(store: PublicationStore) {
    assert.equal(
      store.mixedRecords().some((row) => {
        const requestId = requestIdentity(row)?.requestId;
        return requestId === paired.requestId || requestId === stageRequestId;
      }),
      false,
    );
    const admission = store.recordByDigest(binding.destinationAdmissionSha256);
    const source = store.recordByDigest(binding.sourceAdmissionSha256);
    assert.ok(admission?.kind === "generated-candidate-admitted");
    assert.ok(source?.kind === "native-source-admitted");
    const candidate = openCandidate(store, admission.candidateId);
    assert.equal(digest(admission.root), binding.destinationRootClaimSha256);
    assert.equal(
      digest(
        requireNamedPlacementScaffold(store, candidate).map(
          ({ selection }) => selection,
        ),
      ),
      paired.priorSettlementsSha256,
    );
    const finalLocation = store.location(candidate.root, paired.destinationTop);
    assert.equal(
      nativeValue(
        store.native.observeAt(
          candidate.root,
          store.name(paired.destinationTop),
        ),
      ).kind,
      "absent",
    );
    const staging = catalogDirectory(store, "staging");
    const staged = store
      .records()
      .filter((row) => "requestId" in row && row.requestId === stageRequestId);
    const [reserve, claim, fileClaim] = staged;
    if (createsStage) {
      assert.equal(staged.length, 0);
    } else {
      if (staged.length === 0)
        refuse(
          "unowned-output",
          "No fixture stage belongs to this signed approval.",
        );
      assert.equal(staged.length, 3);
      assert.ok(
        reserve?.kind === "stage-reserved" &&
          reserve.purpose === "named-placement",
      );
      assert.ok(
        claim?.kind === "stage-claimed" && claim.purpose === "named-placement",
      );
      assert.ok(fileClaim?.kind === "file-claimed");
      assert.equal(reserve.attemptId, claim.attemptId);
      assert.equal(fileClaim.attemptId, claim.attemptId);
      assert.ok(sameLocation(reserve.finalLocation, finalLocation));
      assert.ok(
        sameLocation(
          reserve.stageLocation,
          store.location(staging, claim.attemptId),
        ),
      );
      assert.ok(sameLocation(claim.finalLocation, finalLocation));
      assert.equal(fileClaim.path, paired.destinationTop);
      assert.deepEqual(fileClaim.planned, member.body);
      assert.ok(sameLocation(claim.stage.location, fileClaim.file.location));
      assert.ok(sameObject(claim.stage.object, fileClaim.file.object));
      assert.deepEqual(claim.stage.metadata, fileClaim.file.metadata);
      store.requireClaim(staging, claim.attemptId, fileClaim.file);
      const file = store.openFile(
        staging,
        claim.attemptId,
        fileClaim.file,
        "read",
      );
      assert.deepEqual(
        store.observation(file).metadata,
        fileClaim.file.metadata,
      );
    }
    return {
      candidate,
      source,
      staging,
      claim: claim?.kind === "stage-claimed" ? claim : undefined,
    };
  }

  if (action === "observe") {
    const {
      openNamedPlacementSlot,
      verifyNamedPlacementSlot,
    }: typeof import("../../src/controls-publication/native-named-placement-contract.js") =
      await load("native-named-placement-contract.js");
    return withPublicationOwner({
      mutate: false,
      context: { exclusionPaths: [] },
      run(store, release) {
        verify(store, release);
        const { staging, claim } = inspect(store);
        assert.ok(claim);
        const slot = openNamedPlacementSlot(
          store,
          staging,
          claim.attemptId,
          claim.stage,
        );
        const files = verifyNamedPlacementSlot(store, slot, [
          { member, directories: [], file: claim.stage },
        ]);
        return { kind: "observed-fixture-stage", files, effects: [] };
      },
    });
  }

  return withPublicationOwner({
    mutate: true,
    existingOnly: true,
    family: "named-placement",
    requestId: paired.requestId,
    context: { exclusionPaths: [] },
    validateBeforeSync(store, release) {
      store.withReadHandles(() => {
        verify(store, release);
        inspect(store);
      });
    },
    run(store) {
      const { candidate, source, staging, claim } = inspect(store);
      if (createsStage) {
        const seeded = store.stagedRegular({
          requestId: stageRequestId,
          staging,
          finalParent: candidate.root,
          finalName: binding.destinationTop,
          purpose: "named-placement",
        });
        const attemptId = seeded.claim.attemptId;
        if (action === "claim") {
          const claimed = store.claimFile(staging, attemptId, {
            requestId: stageRequestId,
            attemptId,
            path: paired.destinationTop,
            planned: member.body,
          });
          nativeEffect(
            store.native.syncFile({
              interval: store.mutating(),
              file: claimed.file,
            }),
          );
          store.syncDirectory(staging);
          return {
            kind: "claimed-stage",
            attemptId,
            object: claimed.claim.object,
          };
        }
        const bytes = Buffer.from(
          `Synthetic custody specimen ${binding.destinationTop}`,
        );
        assert.equal(bytes.byteLength, member.body.byteLength);
        assert.equal(sha256(bytes), member.body.byteSha256);
        const staged = store.write(staging, attemptId, {
          requestId: stageRequestId,
          attemptId,
          path: binding.destinationTop,
          bytes,
        });
        const time = signedTime(member.sourceMtimeNs);
        const setter = store.native.setNamedPlacementTime;
        assert.ok(setter);
        nativeEffect(
          setter({
            interval: store.mutating(),
            file: seeded.handle,
            expectedObject: staged.object,
            seconds: String(time.seconds),
            nanoseconds: Number(time.nanoseconds),
          }),
        );
        nativeEffect(
          store.native.syncFile({
            interval: store.mutating(),
            file: seeded.handle,
          }),
        );
        store.syncDirectory(staging);
        return { kind: "seeded-stage", attemptId, object: staged.object };
      }
      assert.ok(claim);
      const file = store.openFile(staging, claim.attemptId, claim.stage);
      const setters = withOwnedNamedPlacementMembers(
        store,
        {
          sourceCandidateId: source.scope.candidateId,
          sourceReceiptSha256: binding.sourceReceiptSha256,
          manifestSha256: binding.sourceManifestSha256,
        },
        (openMember) => {
          const nativeInput = {
            interval: store.mutating(),
            source: openMember({
              ordinal: member.sourceMemberOrdinal,
              memberSha256: member.sourceMemberSha256,
              rawPathComponents: placementSourceLocations(
                copy.operation.source.pathHex,
                false,
              ),
              bytes: member.body,
            }),
            file,
            expectedObject: claim.stage.object,
            length: member.body.byteLength,
            sha256: member.body.byteSha256,
            targetGid: claim.stage.metadata.gid,
            attributes,
          };
          if (action === "stage") {
            const stage = store.native.stagePairedNamedPlacementFile;
            assert.ok(stage);
            const time = signedTime(member.sourceMtimeNs);
            return nativeEffect(
              stage({
                ...nativeInput,
                seconds: String(time.seconds),
                nanoseconds: Number(time.nanoseconds),
              }),
            );
          }
          const setter = store.native.preserveFixtureNamedPlacementMetadata;
          assert.ok(setter);
          return nativeEffect(
            setter({ ...nativeInput, modifiedNs: member.sourceMtimeNs }),
          );
        },
      );
      requireNamedPlacementScaffold(store, candidate);
      return {
        kind: action === "stage" ? "prepared-native-stage" : "mirrored-stage",
        setters,
        object: claim.stage.object,
      };
    },
  });
}

const result = await (action
  ? stagePair()
  : withPublicationOwner({
      mutate: false,
      context: { exclusionPaths: [] },
      run: verify,
    }));
process.stdout.write(JSON.stringify(result) + "\n");
if (result.kind === "refused") process.exitCode = 2;
