import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { sha256 } from "../../src/controls-publication/codec.js";
import { fixture } from "./native-policy-fixture.js";

test("resolves only the currently installed named placement signer", {
  skip: process.platform !== "darwin",
  timeout: 180_000,
}, async (t) => {
  const f = await fixture("native-named-placement-signer");
  t.diagnostic(`Retained named placement signer fixture ${f.root}`);
  const entry = (name: string) =>
    JSON.stringify(
      pathToFileURL(join(f.host, "src/controls-publication", name)).href,
    );
  function observe(signature?: string) {
    return f.command([
      "--input-type=module",
      "-e",
      `
import { verify } from "node:crypto";
import { withPublicationOwner } from ${entry("owner.js")};
import { readInstalledNamedPlacementSigner } from ${entry("native-source-policy.js")};
const signature = ${JSON.stringify(signature ?? "")};
const exclusionPaths = [${JSON.stringify(join(f.root, "inputs"))}];
const result = await withPublicationOwner({
  mutate: false,
  context: { exclusionPaths },
  run(store) {
    const { key, ...authority } = readInstalledNamedPlacementSigner(store, exclusionPaths);
    const roots = store.native.describeExclusionRoots(store.anchor);
    if (roots.kind !== "ok") throw new Error("Missing verified exclusions.");
    const excludesCallerRoot = roots.value.roots.some(({locatorBase64}) =>
      locatorBase64 === Buffer.from(exclusionPaths[0]).toString("base64"));
    return { kind: "installed-signer", ...authority, excludesCallerRoot, verified: verify(null,
      Buffer.from("synthetic named placement"), key, Buffer.from(signature, "base64")) };
  },
});
process.stdout.write(JSON.stringify(result));
`,
    ]);
  }
  function signedObservation() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const spki = publicKey.export({ type: "spki", format: "der" });
    return {
      pin: spki.toString("hex"),
      sha: sha256(spki),
      signature: sign(
        null,
        Buffer.from("synthetic named placement"),
        privateKey,
      ).toString("base64"),
    };
  }
  function checked(reply: ReturnType<typeof observe>) {
    assert.equal(reply.status, 0, reply.stdout + reply.stderr);
    return JSON.parse(reply.stdout);
  }

  const original = await f.register();
  const originalLedger = await readFile(f.ledger);
  const absent = checked(observe());
  assert.equal(absent.kind, "refused");
  assert.equal(absent.code, "unsupported-effect");
  assert.deepEqual(await readFile(f.ledger), originalLedger);

  const first = signedObservation();
  const firstRequest = {
    ...f.registrationInput,
    requestId: "enroll-named-placement-signer",
    expectedPriorRegistration: original,
    namedPlacementApprovalSpkiHex: first.pin,
  };
  const installed = await f.run("register", firstRequest);
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const installedDigest = installed.value.registrationDigest;
  assert.equal(typeof installedDigest, "string");
  const installedLedger = await readFile(f.ledger);
  assert.deepEqual(checked(observe(first.signature)), {
    kind: "installed-signer",
    approvalKeySha256: first.sha,
    registrationSha256: installedDigest,
    excludesCallerRoot: true,
    verified: true,
  });
  const repeated = await f.run("register", firstRequest);
  assert.equal(repeated.status, 0, JSON.stringify(repeated.value));
  assert.deepEqual(repeated.value, installed.value);
  assert.deepEqual(await readFile(f.ledger), installedLedger);

  const next = signedObservation();
  const stale = await f.run("register", {
    ...firstRequest,
    requestId: "rotate-stale-named-placement-signer",
    namedPlacementApprovalSpkiHex: next.pin,
  });
  assert.equal(stale.status, 2, JSON.stringify(stale.value));
  assert.equal(stale.value.code, "stale-head");
  assert.deepEqual(await readFile(f.ledger), installedLedger);

  const rotated = await f.run("register", {
    ...firstRequest,
    requestId: "rotate-named-placement-signer",
    expectedPriorRegistration: installedDigest,
    namedPlacementApprovalSpkiHex: next.pin,
  });
  assert.equal(rotated.status, 0, JSON.stringify(rotated.value));
  const rotatedLedger = await readFile(f.ledger);
  assert.deepEqual(checked(observe(first.signature)), {
    kind: "installed-signer",
    approvalKeySha256: next.sha,
    registrationSha256: rotated.value.registrationDigest,
    excludesCallerRoot: true,
    verified: false,
  });
  assert.equal(checked(observe(next.signature)).verified, true);
  const old = await f.run("register", firstRequest);
  assert.equal(old.status, 0, JSON.stringify(old.value));
  assert.deepEqual(old.value, installed.value);
  assert.deepEqual(await readFile(f.ledger), rotatedLedger);
});
