import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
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

test("qualifies the exact signed quarantine pair and mirrors it only on a fixture-owned stage", {
  skip: process.platform !== "darwin",
  timeout: 540_000,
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
  const mixedRoot = "paired-group";
  const mixedPairPath = `${mixedRoot}/paired.pdf`;
  const mixedOrdinaryPath = `${mixedRoot}/ordinary.pdf`;
  const streamPairPath = "Streamed paired specimen.pdf";
  const streamBody = Buffer.alloc(300 * 1024 + 97, 0x52);
  const paths = [
    ordinaryPath,
    pairPath,
    partialPath,
    extraPath,
    mixedPairPath,
    mixedOrdinaryPath,
    streamPairPath,
  ];
  const quarantine = Buffer.from("0081;00000000;;");
  const lastUse = Buffer.alloc(16, 3);
  const directory = (name: string) => ({
    kind: "directory" as const,
    pathHex: Buffer.from(name).toString("hex"),
  });
  const members: SourceMember[] = [
    "",
    "issued",
    "issued/originals",
    mixedRoot,
  ].map(directory);
  await mkdir(dirname(join(f.source, ordinaryPath)), {
    recursive: true,
    mode: 0o700,
  });
  await mkdir(join(f.source, mixedRoot), { mode: 0o700 });
  for (const name of paths) {
    const body =
      name === streamPairPath
        ? streamBody
        : Buffer.from(`Synthetic custody specimen ${name}`);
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
  for (const name of [
    pairPath,
    partialPath,
    extraPath,
    mixedPairPath,
    streamPairPath,
  ])
    setAttribute(name, "com.apple.quarantine", quarantine);
  for (const name of [pairPath, extraPath, mixedPairPath, streamPairPath])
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
  const pairedPrepare = (args: string[]) =>
    f.command([
      host,
      "prepare-named-placement",
      ...args,
      "--preserve-paired-source-metadata",
    ]);
  const pairedPrepared = pairedPrepare(operands(pairPath, "paired-donor"));
  assert.equal(
    pairedPrepared.status,
    0,
    pairedPrepared.stdout + pairedPrepared.stderr,
  );
  const pairedPreview = JSON.parse(pairedPrepared.stdout);
  assert.equal(pairedPreview.kind, "named-subtree-preflighted");
  assert.equal(pairedPreview.authority, "unadmitted");
  assert.deepEqual(pairedPreview.effects, []);
  assert.deepEqual(pairedPreview.packet, preview.packet);
  assert.equal(pairedPreview.bindingSha256, digest(pairedPreview.binding));
  const mixed = pairedPrepare(operands(mixedPairPath, "mixed-donor"));
  assert.equal(mixed.status, 0, mixed.stdout + mixed.stderr);
  const mixedPreview = JSON.parse(mixed.stdout);
  assert.equal(mixedPreview.authority, "unadmitted");
  assert.deepEqual(mixedPreview.effects, []);
  const mixedBinding: NamedMetadataSubtreeBinding = mixedPreview.binding;
  assert.equal(
    mixedBinding.encoding,
    "academic-os-named-artifact-placement-approval/3",
  );
  assert.equal(mixedBinding.members.length, 2);
  assert.equal(
    mixedBinding.members.find(
      (member) => member.destinationPath.join("/") === mixedPairPath,
    )?.sourceMetadata.kind,
    "quarantine-and-last-use",
  );
  assert.equal(
    mixedBinding.members.find(
      (member) => member.destinationPath.join("/") === mixedOrdinaryPath,
    )?.sourceMetadata.kind,
    "ordinary",
  );
  const lacksPair = pairedPrepare(ordinaryArgs);
  assert.equal(lacksPair.status, 2, lacksPair.stdout + lacksPair.stderr);
  assert.equal(JSON.parse(lacksPair.stdout).code, "unsupported-effect");
  assert.deepEqual(await readFile(f.ledger), initial);
  assert.deepEqual(await readdir(target), scaffold);
  const pairOrdinal = Number(held.operationOrdinal);
  const pairOperation = compiled.plan.operations[pairOrdinal];
  assert.equal(pairOperation?.kind, "copy-retained-regular");
  const [top] = held.destinationPath;
  assert.equal(top, pairPath);
  const profile = held.metadata;
  const pairedBinding: NamedMetadataSubtreeBinding = pairedPreview.binding;
  assert.deepEqual(pairedBinding, {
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
  } satisfies NamedMetadataSubtreeBinding);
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
  const qualify = (
    path: string,
    action?: "seed" | "mirror" | "observe" | "claim" | "stage",
  ) =>
    f.command([
      fileURLToPath(probe),
      join(f.host, "src", "controls-publication"),
      path,
      ...(action ? [action] : []),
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
  const exactPairedMetadata = pairedBinding.members[0].sourceMetadata;
  assert.equal(exactPairedMetadata.kind, "quarantine-and-last-use");
  const wrongProfile = {
    ...pairedBinding,
    members: [
      {
        ...pairedBinding.members[0],
        sourceMetadata: {
          ...exactPairedMetadata,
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

  const testAddon = f.command([
    "--input-type=module",
    "-e",
    'import assert from "node:assert/strict"; import {createRequire} from "node:module"; const addon = createRequire(import.meta.url)(process.argv[1]); assert.equal(addon.buildKind, "production"); assert.equal("preserveFixtureNamedPlacementMetadata" in addon, false); assert.equal(typeof addon.observePairedNamedPlacementFile, "function"); assert.equal(typeof addon.stagePairedNamedPlacementFile, "function");',
    fileURLToPath(
      new URL(
        "../../src/controls-publication/native/publication-native.node",
        import.meta.url,
      ),
    ),
  ]);
  assert.equal(testAddon.status, 0, testAddon.stdout + testAddon.stderr);
  const seeded = qualify(pairedPath, "seed");
  assert.equal(seeded.status, 0, seeded.stdout + seeded.stderr);
  const seededStage = JSON.parse(seeded.stdout);
  assert.equal(seededStage.kind, "seeded-stage");
  const stage = join(catalog, "staging", seededStage.attemptId);
  const epoch = async (file = stage) => {
    const {
      ino,
      dev,
      birthtimeNs,
      mtimeNs,
      size,
      mode,
      nlink,
      uid,
      gid,
      ctimeNs,
    } = await lstat(file, { bigint: true });
    return {
      steady: { ino, dev, birthtimeNs, mtimeNs, size, mode, nlink, uid, gid },
      ctimeNs,
    };
  };
  const readAttribute = (file: string, name: string) => {
    const read = spawnSync("/usr/bin/xattr", ["-px", name, file], {
      encoding: "utf8",
      timeout: 10_000,
    });
    return {
      status: read.status,
      bytes: Buffer.from(read.stdout.replace(/\s+/gu, ""), "hex"),
    };
  };
  const requireAttribute = (file: string, name: string, expected: Buffer) => {
    assert.deepEqual(readAttribute(file, name), { status: 0, bytes: expected });
  };
  const quarantineName = "com.apple.quarantine";
  const lastUseName = "com.apple.lastuseddate#PS";
  const beforePair = await epoch();
  assert.equal(String(beforePair.steady.ino), seededStage.object.inode);
  assert.equal(String(beforePair.steady.mtimeNs), held.sourceMtimeNs);
  assert.equal(sha256(await readFile(stage)), pairOperation.source.byteSha256);
  assert.equal(readAttribute(stage, quarantineName).status, 1);
  assert.equal(readAttribute(stage, lastUseName).status, 1);
  const stagedLedger = await readFile(f.ledger);
  const noPairIntent = await f.records();
  assert.equal(
    noPairIntent.some(
      (row) =>
        row.kind === "native-named-placement-intent" &&
        row.binding.encoding ===
          "academic-os-named-artifact-placement-approval/3",
    ),
    false,
  );

  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-fixture-named-quarantine",
      action: "kill",
    }),
    { mode: 0o600 },
  );
  const interrupted = qualify(pairedPath, "mirror");
  assert.equal(
    interrupted.signal,
    "SIGKILL",
    interrupted.stdout + interrupted.stderr,
  );
  await unlink(f.checkpoint);
  const fault = JSON.parse(
    await readFile(join(f.root, "fault-hit.json"), "utf8"),
  );
  assert.equal(fault.edge, "after-fixture-named-quarantine");
  requireAttribute(stage, quarantineName, quarantine);
  assert.equal(readAttribute(stage, lastUseName).status, 1);
  assert.deepEqual((await epoch()).steady, beforePair.steady);
  assert.deepEqual(await readFile(f.ledger), stagedLedger);
  assert.deepEqual(await readdir(target), scaffold);
  const partialEpoch = await epoch();
  const incomplete = qualify(pairedPath, "observe");
  assert.equal(incomplete.status, 2, incomplete.stdout + incomplete.stderr);
  assert.equal(JSON.parse(incomplete.stdout).code, "evidence-mismatch");
  assert.deepEqual(await epoch(), partialEpoch);
  assert.deepEqual(await readFile(f.ledger), stagedLedger);

  const resumed = qualify(pairedPath, "mirror");
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.deepEqual(JSON.parse(resumed.stdout), {
    kind: "mirrored-stage",
    setters: 1,
    object: seededStage.object,
  });
  requireAttribute(stage, quarantineName, quarantine);
  requireAttribute(stage, lastUseName, lastUse);
  assert.equal(sha256(await readFile(stage)), pairOperation.source.byteSha256);
  const settledPair = await epoch();
  assert.deepEqual(settledPair.steady, beforePair.steady);
  const observed = qualify(pairedPath, "observe");
  assert.equal(observed.status, 0, observed.stdout + observed.stderr);
  const currentPair = JSON.parse(observed.stdout);
  assert.equal(currentPair.kind, "observed-fixture-stage");
  assert.deepEqual(currentPair.effects, []);
  assert.equal(currentPair.files.length, 1);
  assert.deepEqual(currentPair.files[0].body, pairedBinding.members[0].body);
  assert.deepEqual(currentPair.files[0].claim.object, seededStage.object);
  assert.equal(currentPair.files[0].modifiedNs, held.sourceMtimeNs);
  assert.deepEqual(await epoch(), settledPair);
  assert.deepEqual(await readFile(f.ledger), stagedLedger);
  const replayed = qualify(pairedPath, "mirror");
  assert.equal(replayed.status, 0, replayed.stdout + replayed.stderr);
  assert.deepEqual(JSON.parse(replayed.stdout), {
    kind: "mirrored-stage",
    setters: 0,
    object: seededStage.object,
  });
  assert.deepEqual(await epoch(), settledPair);
  assert.deepEqual(await readFile(f.ledger), stagedLedger);
  assert.deepEqual(await readdir(target), scaffold);
  const stagingNames = await readdir(join(catalog, "staging"));
  for (const [requestId, code] of [
    ["another-paired-donor", "unowned-output"],
    [digest(signed), "request-conflict"],
  ] as const) {
    const otherApproval = join(
      f.root,
      "inputs",
      `${code}-paired-approval.json`,
    );
    await writeFile(
      otherApproval,
      encodePublication(signedPairedPacket({ ...pairedBinding, requestId })),
      { mode: 0o600 },
    );
    const result = qualify(otherApproval, "mirror");
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.equal(JSON.parse(result.stdout).code, code);
    assert.deepEqual(await epoch(), settledPair);
    assert.deepEqual(await readFile(f.ledger), stagedLedger);
    assert.deepEqual(await readdir(join(catalog, "staging")), stagingNames);
    assert.deepEqual(await readdir(target), scaffold);
  }
  const retainedDonor = join(
    catalog,
    "native-sources",
    acquired.candidateId,
    "payload",
    pairPath,
  );
  requireAttribute(retainedDonor, quarantineName, quarantine);
  requireAttribute(retainedDonor, lastUseName, lastUse);
  const streamPreviewRun = pairedPrepare(
    operands(streamPairPath, "streamed-paired-donor"),
  );
  assert.equal(
    streamPreviewRun.status,
    0,
    streamPreviewRun.stdout + streamPreviewRun.stderr,
  );
  const streamPreview = JSON.parse(streamPreviewRun.stdout);
  assert.deepEqual(streamPreview.packet, preview.packet);
  const streamBinding: NamedMetadataSubtreeBinding = streamPreview.binding;
  const [streamMember] = streamBinding.members;
  assert.equal(streamMember.body.byteLength, streamBody.length);
  assert.equal(streamMember.body.byteSha256, sha256(streamBody));
  const streamApproval = join(f.root, "inputs", "stream-paired-approval.json");
  await writeFile(
    streamApproval,
    encodePublication(signedPairedPacket(streamBinding)),
    { mode: 0o600 },
  );
  const claimed = qualify(streamApproval, "claim");
  assert.equal(claimed.status, 0, claimed.stdout + claimed.stderr);
  const streamStage = JSON.parse(claimed.stdout);
  assert.equal(streamStage.kind, "claimed-stage");
  const streamFile = join(catalog, "staging", streamStage.attemptId);
  assert.equal((await epoch(streamFile)).steady.size, 0n);
  const streamLedger = await readFile(f.ledger);
  for (const edge of [
    "after-named-placement-stream-write",
    "after-named-placement-quarantine",
  ]) {
    await writeFile(f.checkpoint, JSON.stringify({ edge, action: "kill" }), {
      mode: 0o600,
    });
    const stopped = qualify(streamApproval, "stage");
    assert.equal(stopped.signal, "SIGKILL", stopped.stdout + stopped.stderr);
    await unlink(f.checkpoint);
    assert.equal(
      JSON.parse(await readFile(join(f.root, "fault-hit.json"), "utf8")).edge,
      edge,
    );
    const current = await epoch(streamFile);
    assert.equal(String(current.steady.ino), streamStage.object.inode);
    const received = await readFile(streamFile);
    assert.deepEqual(received, streamBody.subarray(0, received.length));
    if (edge === "after-named-placement-stream-write") {
      assert.ok(received.length > 0 && received.length < streamBody.length);
      assert.equal(readAttribute(streamFile, quarantineName).status, 1);
    } else {
      assert.equal(received.length, streamBody.length);
      assert.equal(String(current.steady.mtimeNs), streamMember.sourceMtimeNs);
      requireAttribute(streamFile, quarantineName, quarantine);
    }
    assert.equal(readAttribute(streamFile, lastUseName).status, 1);
    assert.deepEqual(await readFile(f.ledger), streamLedger);
  }
  const complete = qualify(streamApproval, "stage");
  assert.equal(complete.status, 0, complete.stdout + complete.stderr);
  assert.deepEqual(JSON.parse(complete.stdout), {
    kind: "prepared-native-stage",
    setters: 1,
    object: streamStage.object,
  });
  const completeEpoch = await epoch(streamFile);
  const coldStream = qualify(streamApproval, "stage");
  assert.equal(coldStream.status, 0, coldStream.stdout + coldStream.stderr);
  assert.deepEqual(JSON.parse(coldStream.stdout), {
    kind: "prepared-native-stage",
    setters: 0,
    object: streamStage.object,
  });
  assert.deepEqual(await epoch(streamFile), completeEpoch);
  assert.equal(
    String(completeEpoch.steady.mtimeNs),
    streamMember.sourceMtimeNs,
  );
  assert.deepEqual(await readFile(streamFile), streamBody);
  requireAttribute(streamFile, quarantineName, quarantine);
  requireAttribute(streamFile, lastUseName, lastUse);
  assert.deepEqual(await readFile(f.ledger), streamLedger);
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
