import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  digest,
  encodePublication,
  sha256,
} from "../../src/controls-publication/codec.js";
import type { ApprovalBinding } from "../../src/controls-publication/generated/native-artifact-plan-acceptance-3.js";
import type { NamedMetadataSubtreeBinding } from "../../src/controls-publication/generated/native-named-placement-3.js";
import { readNamedPlacementRecord } from "../../src/controls-publication/native-named-placement-contract.js";
import { compileNativeArtifactPlan } from "../../src/migration/native-artifact-plan/compile.js";
import type { SourceMember } from "../../src/migration/native-artifact-plan/input.js";
import { compareNames } from "../../src/naming/unicode.js";
import { artifact, request } from "../naming/fixtures.js";
import { publicationFixture } from "./fixtures.js";
import { fixture, raw } from "./native-policy-fixture.js";

test("reports the exact sealed quarantine pair and rereads an ordinary signed settlement without donor data", {
  skip: process.platform !== "darwin",
  timeout: 360_000,
}, async (t) => {
  const f = await fixture("named-placement-source-metadata");
  t.diagnostic(`Retained named source metadata fixture ${f.root}`);
  const host = join(f.host, "publication.mjs");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const registration = await f.run("register", {
    ...f.registrationInput,
    namedPlacementApprovalSpkiHex: publicKey
      .export({ type: "spki", format: "der" })
      .toString("hex"),
  });
  assert.equal(registration.status, 0, JSON.stringify(registration.value));
  const installed = await f.run("install-native-source-policy", {
    requestId: "source-metadata-policy",
    deploymentRegistrationDigest: registration.value.registrationDigest,
    expectedPriorGeneration: null,
    slots: [
      {
        sourceKey: "private-one",
        enclosureLocatorBase64: raw(f.enclosure),
        snapshotLocatorBase64: raw(f.source),
      },
    ],
  });
  assert.equal(installed.status, 0, JSON.stringify(installed.value));

  const suffix = artifact().source.filename;
  const ordinaryPath = `issued/originals/${suffix}`;
  const pairPath = "Quarantine specimen.pdf";
  const partialPath = "Partial profile specimen.pdf";
  const extraPath = "Extra metadata specimen.pdf";
  const paths = [ordinaryPath, pairPath, partialPath, extraPath];
  const quarantine = Buffer.from("0081;00000000;;");
  const lastUse = Buffer.alloc(16, 3);
  const directory = (name: string) => ({
    kind: "directory" as const,
    pathHex: Buffer.from(name).toString("hex"),
  });
  const members: SourceMember[] = ["", "issued", "issued/originals"].map(
    directory,
  );
  await mkdir(dirname(join(f.source, ordinaryPath)), {
    recursive: true,
    mode: 0o700,
  });
  for (const name of paths) {
    const body = Buffer.from(`Synthetic custody specimen ${name}`);
    await writeFile(join(f.source, name), body, { mode: 0o600 });
    members.push({
      kind: "regular",
      pathHex: Buffer.from(name).toString("hex"),
      byteLength: body.length,
      byteSha256: sha256(body),
    });
  }
  const setAttribute = (file: string, attribute: string, value: Uint8Array) => {
    const result = spawnSync(
      "/usr/bin/xattr",
      [
        "-wx",
        attribute,
        Buffer.from(value).toString("hex"),
        join(f.source, file),
      ],
      { encoding: "utf8", timeout: 10_000 },
    );
    assert.equal(result.status, 0, result.stderr);
  };
  for (const name of [pairPath, partialPath, extraPath])
    setAttribute(name, "com.apple.quarantine", quarantine);
  for (const name of [pairPath, extraPath])
    setAttribute(name, "com.apple.lastuseddate#PS", lastUse);
  setAttribute(extraPath, "org.academic-os.synthetic", Buffer.from("extra"));
  members.sort((a, b) => compareNames(a.pathHex, b.pathHex));
  const [ordinary] = members.filter(
    (it) => it.pathHex === Buffer.from(ordinaryPath).toString("hex"),
  );
  assert.ok(ordinary);

  const acquire = f.command([
    host,
    "create-native-source",
    "--source-key",
    "private-one",
    "--request",
    "metadata-acquisition",
  ]);
  assert.equal(acquire.status, 0, acquire.stdout + acquire.stderr);
  const acquired = JSON.parse(acquire.stdout);
  assert.equal(acquired.kind, "admitted");
  const create = f.command([
    host,
    "create-generated-candidate",
    "--request",
    "metadata-candidate",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(create.status, 0, create.stdout + create.stderr);
  const created = JSON.parse(create.stdout);
  const candidateId = created.candidate.candidateId;
  const catalog = join(f.anchor, "academic-os-control-publication");
  const target = join(catalog, "candidates", candidateId);
  const scaffold = await readdir(target);
  const historical = sha256(Buffer.from("synthetic prior metadata preview"));
  const { identity } = publicationFixture();
  const source = {
    rootId: historical,
    admissionSha256: historical,
    receiptSha256: historical,
    preservationPolicySha256: digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy: "darwin-native-provenance-accounted/1",
    }),
    manifestSha256: digest(members),
    members,
  };
  const destination = {
    rootId: digest("synthetic prior metadata target"),
    headSha256: null,
    occupiedPaths: [],
  };
  const first = artifact({
    source: { ...artifact().source, id: `source:${digest(ordinary)}` },
  });
  const packet = encodePublication({
    schemaVersion: 2,
    source,
    destination,
    naming: { ...request([first]), module: identity, targetContractVersion: 8 },
    retain: paths.slice(1).map((path) => ({
      pathHex: Buffer.from(path).toString("hex"),
      reason: "unchanged-material",
      evidence: ["Retain this isolated synthetic member."],
    })),
  });
  const compiled = compileNativeArtifactPlan(packet, {
    sourceSha256: digest(source),
    destinationSha256: digest(destination),
  });
  if (compiled.outcome !== "compiled") assert.fail(JSON.stringify(compiled));
  const prior = {
    encoding: "academic-os-native-artifact-plan-approval/1",
    scope: "isolated-genesis-acceptance-only",
    requestId: "synthetic-metadata-template",
    releaseDigest: historical,
    catalog: { hostSha256: historical, ledgerClaimSha256: historical },
    packet: { byteLength: packet.length, byteSha256: sha256(packet) },
    planVersion: 2,
    planSha256: compiled.planSha256,
    module: { id: identity.module, code: identity.moduleCode },
    source: {
      candidateId: `native-${historical}`,
      admissionSha256: source.admissionSha256,
      receiptSha256: source.receiptSha256,
      copiedManifestSha256: historical,
      observationSha256: digest(source),
    },
    destination: {
      candidateId: `candidate-${historical}`,
      admissionSha256: historical,
      observationSha256: historical,
      projectionSha256: digest(destination),
      expectedHeadSha256: null,
    },
  } satisfies ApprovalBinding;
  const acceptance = encodePublication({
    schemaVersion: 3,
    kind: "native-artifact-plan-accepted",
    approvalBinding: prior,
    approvalBindingSha256: digest(prior),
  });
  const packetPath = join(f.root, "inputs", "packet.json");
  const acceptancePath = join(f.root, "inputs", "acceptance.json");
  await writeFile(packetPath, packet, { mode: 0o600 });
  await writeFile(acceptancePath, acceptance, { mode: 0o600 });
  const operands = (name: string, requestId: string) => {
    const pathHex = Buffer.from(name).toString("hex");
    const ordinal = compiled.plan.operations.findIndex(
      ({ source }) => source.pathHex === pathHex,
    );
    const operation = compiled.plan.operations[ordinal];
    assert.ok(operation);
    return [
      "--request",
      requestId,
      "--candidate",
      candidateId,
      "--source-candidate",
      acquired.candidateId,
      "--packet",
      packetPath,
      "--template-acceptance",
      acceptancePath,
      "--template-acceptance-sha256",
      sha256(acceptance),
      "--operation",
      String(ordinal),
      "--operation-sha256",
      digest(operation),
      "--subtree",
    ];
  };
  const initial = await readFile(f.ledger);
  const paired = f.command([
    host,
    "prepare-named-placement",
    ...operands(pairPath, "paired-donor"),
  ]);
  assert.equal(paired.status, 2, paired.stdout + paired.stderr);
  const refusal = JSON.parse(paired.stdout);
  assert.equal(refusal.code, "unsupported-effect");
  assert.equal(refusal.evidence.length, 2);
  const held = JSON.parse(refusal.evidence[1]);
  assert.equal(held.sourceReceiptSha256, acquired.receipt.sha256);
  assert.match(held.sourceManifestSha256, /^[a-f0-9]{64}$/u);
  assert.match(held.sourceMemberSha256, /^[a-f0-9]{64}$/u);
  assert.deepEqual(held.metadata, {
    kind: "quarantine-and-last-use",
    quarantine: {
      byteLength: String(quarantine.length),
      sha256: sha256(quarantine),
    },
    lastUse: { byteLength: String(lastUse.length), sha256: sha256(lastUse) },
  });
  for (const [name, id] of [
    [partialPath, "partial-donor"],
    [extraPath, "extra-donor"],
  ] as const) {
    const result = f.command([
      host,
      "prepare-named-placement",
      ...operands(name, id),
    ]);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    const unsupported = JSON.parse(result.stdout);
    assert.equal(unsupported.code, "unsupported-effect");
    assert.equal(unsupported.evidence.length, 1);
  }
  assert.deepEqual(await readFile(f.ledger), initial);
  assert.deepEqual(await readdir(target), scaffold);

  const ordinaryArgs = operands(ordinaryPath, "ordinary-donor");
  const prepare = f.command([host, "prepare-named-placement", ...ordinaryArgs]);
  assert.equal(prepare.status, 0, prepare.stdout + prepare.stderr);
  const preview = JSON.parse(prepare.stdout);
  const pairOrdinal = Number(held.operationOrdinal);
  const pairOperation = compiled.plan.operations[pairOrdinal];
  assert.equal(pairOperation?.kind, "copy-retained-regular");
  const [top] = held.destinationPath;
  assert.equal(top, pairPath);
  const profile = held.metadata;
  const pairedBinding = {
    ...preview.binding,
    encoding: "academic-os-named-artifact-placement-approval/3",
    requestId: "paired-donor",
    destinationTop: top,
    members: [
      {
        operationOrdinal: pairOrdinal,
        operationSha256: held.operationSha256,
        sourceMemberOrdinal: held.sourceMemberOrdinal,
        sourceMemberSha256: held.sourceMemberSha256,
        sourceMtimeNs: held.sourceMtimeNs,
        destinationPath: held.destinationPath,
        body: {
          byteLength: pairOperation.source.byteLength,
          byteSha256: pairOperation.source.byteSha256,
        },
        sourceMetadata: {
          kind: "quarantine-and-last-use",
          quarantine: {
            byteLength: quarantine.length,
            sha256: profile.quarantine.sha256,
          },
          lastUse: { byteLength: 16, sha256: profile.lastUse.sha256 },
        },
      },
    ],
  } satisfies NamedMetadataSubtreeBinding;
  const signedPairedPacket = (binding: NamedMetadataSubtreeBinding) => ({
    schemaVersion: 3,
    kind: "native-named-placement-intent",
    packet: preview.packet,
    binding,
    signatureBase64: sign(
      null,
      encodePublication(binding),
      privateKey,
    ).toString("base64"),
  });
  const signed = signedPairedPacket(pairedBinding);
  assert.deepEqual(readNamedPlacementRecord(encodePublication(signed)), signed);
  const withoutPair = {
    ...signed,
    binding: {
      ...pairedBinding,
      members: [
        { ...pairedBinding.members[0], sourceMetadata: { kind: "ordinary" } },
      ],
    },
  };
  assert.throws(() => readNamedPlacementRecord(encodePublication(withoutPair)));
  const pairedPath = join(f.root, "inputs", "paired-approval.json");
  await writeFile(pairedPath, encodePublication(signed), { mode: 0o600 });
  const probe = new URL(
    "./native-named-placement-signed-metadata-probe.js",
    import.meta.url,
  );
  const qualify = (path: string) =>
    f.command([
      fileURLToPath(probe),
      join(f.host, "src", "controls-publication"),
      path,
    ]);
  const verifiedPair = qualify(pairedPath);
  assert.equal(
    verifiedPair.status,
    0,
    verifiedPair.stdout + verifiedPair.stderr,
  );
  const qualified = JSON.parse(verifiedPair.stdout);
  assert.equal(qualified.kind, "named-placement-source-metadata");
  assert.equal(qualified.currentData, "not-read");
  assert.deepEqual(qualified.effects, []);
  assert.deepEqual(qualified.members[0].metadata, held.metadata);
  const wrongProfile = {
    ...pairedBinding,
    members: [
      {
        ...pairedBinding.members[0],
        sourceMetadata: {
          ...pairedBinding.members[0].sourceMetadata,
          quarantine: { byteLength: quarantine.length, sha256: "0".repeat(64) },
        },
      },
    ],
  } satisfies NamedMetadataSubtreeBinding;
  const differentPath = join(f.root, "inputs", "different-pair.json");
  await writeFile(
    differentPath,
    encodePublication(signedPairedPacket(wrongProfile)),
    { mode: 0o600 },
  );
  const different = qualify(differentPath);
  assert.equal(different.status, 2, different.stdout + different.stderr);
  assert.equal(JSON.parse(different.stdout).code, "evidence-mismatch");
  const refusedWrite = f.command([
    host,
    "apply-named-placement",
    ...operands(pairPath, "paired-donor"),
    "--approval",
    pairedPath,
  ]);
  assert.equal(
    refusedWrite.status,
    2,
    refusedWrite.stdout + refusedWrite.stderr,
  );
  assert.equal(JSON.parse(refusedWrite.stdout).code, "unsupported-effect");
  assert.deepEqual(await readFile(f.ledger), initial);
  assert.deepEqual(await readdir(target), scaffold);
  const approvalPath = join(f.root, "inputs", "approval.json");
  await writeFile(
    approvalPath,
    encodePublication({
      schemaVersion: 3,
      kind: "native-named-placement-intent",
      packet: preview.packet,
      binding: preview.binding,
      signatureBase64: sign(
        null,
        encodePublication(preview.binding),
        privateKey,
      ).toString("base64"),
    }),
    { mode: 0o600 },
  );
  const apply = f.command([
    host,
    "apply-named-placement",
    ...ordinaryArgs,
    "--approval",
    approvalPath,
  ]);
  assert.equal(apply.status, 0, apply.stdout + apply.stderr);
  const settlement = JSON.parse(apply.stdout);
  assert.equal(settlement.kind, "settled-named-subtree");
  const terminal = await readFile(f.ledger);
  const inspectArgs = [
    "inspect-named-placement",
    "--request",
    "ordinary-donor",
    "--settlement-sha256",
    settlement.settlementSha256,
  ];
  const usual = f.command([host, ...inspectArgs]);
  assert.equal(usual.status, 0, usual.stdout + usual.stderr);
  assert.equal(JSON.parse(usual.stdout).kind, "settled-named-subtree");
  const metadata = f.command([host, ...inspectArgs, "--source-metadata"]);
  assert.equal(metadata.status, 0, metadata.stdout + metadata.stderr);
  const { binding } = preview;
  const [member] = binding.members;
  assert.deepEqual(JSON.parse(metadata.stdout), {
    kind: "named-placement-source-metadata",
    requestId: "ordinary-donor",
    sourceReceiptSha256: acquired.receipt.sha256,
    sourceManifestSha256: binding.sourceManifestSha256,
    currentData: "not-read",
    members: [
      {
        operationOrdinal: member.operationOrdinal,
        operationSha256: member.operationSha256,
        sourceMemberOrdinal: member.sourceMemberOrdinal,
        sourceMemberSha256: member.sourceMemberSha256,
        metadata: { kind: "ordinary" },
      },
    ],
    effects: [],
    settlementSha256: settlement.settlementSha256,
  });
  const stale = f.command([
    host,
    ...inspectArgs.slice(0, -1),
    "0".repeat(64),
    "--source-metadata",
  ]);
  assert.equal(stale.status, 2, stale.stdout + stale.stderr);
  assert.equal(JSON.parse(stale.stdout).code, "unowned-output");
  assert.deepEqual(await readFile(f.ledger), terminal);
});
