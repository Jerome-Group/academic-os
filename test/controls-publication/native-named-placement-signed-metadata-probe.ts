import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [runtime, approvalPath] = process.argv.slice(2);
assert.ok(runtime && approvalPath);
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
const { digest }: typeof import("../../src/controls-publication/codec.js") =
  await load("codec.js");
const {
  PublicationFailure,
}: typeof import("../../src/controls-publication/failure.js") =
  await load("failure.js");
const {
  readNamedPlacementRecord,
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
const intent = readNamedPlacementRecord(await readFile(approvalPath));
assert.equal(intent.kind, "native-named-placement-intent");
assert.equal(
  intent.binding.encoding,
  "academic-os-named-artifact-placement-approval/3",
);

const result = await withPublicationOwner({
  mutate: false,
  context: { exclusionPaths: [] },
  run(store, release) {
    const signer = readInstalledNamedPlacementSigner(store, []);
    const { authority } = intent.binding;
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
  },
});
process.stdout.write(JSON.stringify(result) + "\n");
if (result.kind === "refused") process.exitCode = 2;
