import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { readControls } from "../../src/controls/read-controls.js";
import {
  digest,
  encodePublication,
  sha256,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import type { ApprovalBinding } from "../../src/controls-publication/generated/native-artifact-plan-acceptance-3.js";
import type {
  NamedMetadataSubtreeBinding,
  NamedMetadataSubtreeMember,
} from "../../src/controls-publication/generated/native-named-placement-3.js";
import type { Contract9NamedArtifactBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import { readNamedPlacementRecord } from "../../src/controls-publication/native-named-placement-contract.js";
import { compileNativeArtifactPlan } from "../../src/migration/native-artifact-plan/compile.js";
import type { SourceMember } from "../../src/migration/native-artifact-plan/input.js";
import { compareNames } from "../../src/naming/unicode.js";
import { artifact, request } from "../naming/fixtures.js";
import { publicationFixture } from "./fixtures.js";
import { fixture, raw } from "./native-policy-fixture.js";

test("settles a signed paired subtree and reads it through generated Contract 9", {
  skip: process.platform !== "darwin",
  timeout: 720_000,
}, async (t) => {
  const f = await fixture("named-placement-paired-writer");
  t.diagnostic(`Retained paired writer fixture ${f.root}`);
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
  const mixedRoot = "paired-group";
  const mixedPairPath = `${mixedRoot}/paired.pdf`;
  const mixedOrdinaryPath = `${mixedRoot}/ordinary.pdf`;
  const streamBody = Buffer.alloc(300 * 1024 + 97, 0x52);
  const paths = [ordinaryPath, mixedPairPath, mixedOrdinaryPath];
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
      name === mixedPairPath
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
  setAttribute(mixedPairPath, "com.apple.quarantine", quarantine);
  setAttribute(mixedPairPath, "com.apple.lastuseddate#PS", lastUse);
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
  const mixedArgs = operands(mixedPairPath, "mixed-donor");
  const pairedWithoutOption = f.command([
    host,
    "prepare-named-placement",
    ...mixedArgs,
  ]);
  assert.equal(
    pairedWithoutOption.status,
    2,
    pairedWithoutOption.stdout + pairedWithoutOption.stderr,
  );
  assert.equal(
    JSON.parse(pairedWithoutOption.stdout).code,
    "unsupported-effect",
  );
  const pairedPrepare = (args: string[]) =>
    f.command([
      host,
      "prepare-named-placement",
      ...args,
      "--preserve-paired-source-metadata",
    ]);
  const initialPair = pairedPrepare(mixedArgs);
  assert.equal(initialPair.status, 0, initialPair.stdout + initialPair.stderr);
  const prepared = JSON.parse(initialPair.stdout);
  assert.equal(prepared.authority, "unadmitted");
  assert.deepEqual(prepared.effects, []);
  assert.equal(prepared.bindingSha256, digest(prepared.binding));
  const mixedBinding: NamedMetadataSubtreeBinding = prepared.binding;
  assert.equal(
    mixedBinding.encoding,
    "academic-os-named-artifact-placement-approval/3",
  );
  const paired = mixedBinding.members.find(
    ({ destinationPath }) => destinationPath.join("/") === mixedPairPath,
  );
  const plainMember = mixedBinding.members.find(
    ({ destinationPath }) => destinationPath.join("/") === mixedOrdinaryPath,
  );
  assert.equal(mixedBinding.members.length, 2);
  assert.ok(paired);
  assert.deepEqual(paired.sourceMetadata, {
    kind: "quarantine-and-last-use",
    quarantine: { byteLength: quarantine.length, sha256: sha256(quarantine) },
    lastUse: { byteLength: lastUse.length, sha256: sha256(lastUse) },
  });
  assert.deepEqual(plainMember?.sourceMetadata, { kind: "ordinary" });
  assert.deepEqual(await readFile(f.ledger), initial);

  const ordinaryArgs = operands(ordinaryPath, "ordinary-donor");
  const prepare = f.command([host, "prepare-named-placement", ...ordinaryArgs]);
  assert.equal(prepare.status, 0, prepare.stdout + prepare.stderr);
  const preview = JSON.parse(prepare.stdout);
  assert.deepEqual(preview.packet, prepared.packet);
  const approval = (binding: Parameters<typeof encodePublication>[0]) => ({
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
  const signedPairedPacket = (binding: NamedMetadataSubtreeBinding) =>
    approval(binding);
  const ordinaryFile = join(f.root, "inputs", "ordinary-approval.json");
  await writeFile(ordinaryFile, encodePublication(approval(preview.binding)), {
    mode: 0o600,
  });
  const ordinaryApplied = f.command([
    host,
    "apply-named-placement",
    ...ordinaryArgs,
    "--approval",
    ordinaryFile,
  ]);
  assert.equal(
    ordinaryApplied.status,
    0,
    ordinaryApplied.stdout + ordinaryApplied.stderr,
  );
  const settlement = JSON.parse(ordinaryApplied.stdout);
  assert.equal(settlement.kind, "settled-named-subtree");
  const terminal = await readFile(f.ledger);

  const epoch = async (file: string) => {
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
  const mixedApproval = join(f.root, "inputs", "mixed-paired-approval.json");
  const acceptMixed = () =>
    f.command([
      host,
      "apply-named-placement",
      ...mixedArgs,
      "--preserve-paired-source-metadata",
      "--approval",
      mixedApproval,
    ]);
  await writeFile(
    mixedApproval,
    encodePublication(signedPairedPacket(mixedBinding)),
    { mode: 0o600 },
  );
  const stalePrefix = acceptMixed();
  assert.equal(stalePrefix.status, 2, stalePrefix.stdout + stalePrefix.stderr);
  assert.equal(JSON.parse(stalePrefix.stdout).code, "evidence-mismatch");
  assert.deepEqual(await readFile(f.ledger), terminal);
  const currentMixedRun = pairedPrepare(mixedArgs);
  assert.equal(
    currentMixedRun.status,
    0,
    currentMixedRun.stdout + currentMixedRun.stderr,
  );
  const currentMixed = JSON.parse(currentMixedRun.stdout);
  assert.deepEqual(currentMixed.packet, preview.packet);
  assert.equal(
    currentMixed.binding.priorSettlementsSha256,
    digest([
      {
        requestId: "ordinary-donor",
        settlementSha256: settlement.settlementSha256,
      },
    ]),
  );
  const currentBinding: NamedMetadataSubtreeBinding = currentMixed.binding;
  const [firstMember, ...remaining] = currentBinding.members;
  function withWrongLastUse(member: NamedMetadataSubtreeMember) {
    const profile = member.sourceMetadata;
    if (profile.kind === "ordinary") return member;
    return {
      ...member,
      sourceMetadata: {
        ...profile,
        lastUse: { ...profile.lastUse, sha256: "0".repeat(64) },
      },
    };
  }
  const wrongLastUse = signedPairedPacket({
    ...currentBinding,
    members: [
      withWrongLastUse(firstMember),
      ...remaining.map(withWrongLastUse),
    ],
  });
  const wrongLastUseBytes = encodePublication(wrongLastUse);
  assert.deepEqual(readNamedPlacementRecord(wrongLastUseBytes), wrongLastUse);
  const stagesBeforeRefusal = await readdir(join(catalog, "staging"));
  await writeFile(mixedApproval, wrongLastUseBytes, { mode: 0o600 });
  const refusedLastUse = acceptMixed();
  assert.equal(
    refusedLastUse.status,
    2,
    refusedLastUse.stdout + refusedLastUse.stderr,
  );
  assert.equal(JSON.parse(refusedLastUse.stdout).code, "evidence-mismatch");
  assert.deepEqual(await readFile(f.ledger), terminal);
  assert.deepEqual(
    await readdir(join(catalog, "staging")),
    stagesBeforeRefusal,
  );
  await assert.rejects(lstat(join(target, mixedRoot)), { code: "ENOENT" });

  const actualMixed = signedPairedPacket(currentBinding);
  const mixedBytes = encodePublication(actualMixed);
  assert.deepEqual(readNamedPlacementRecord(mixedBytes), actualMixed);
  await writeFile(mixedApproval, mixedBytes, { mode: 0o600 });

  const mixedFinal = join(target, mixedRoot);
  await mkdir(mixedFinal, { mode: 0o700 });
  const competing = await lstat(mixedFinal, { bigint: true });
  const refusedCompetitor = acceptMixed();
  assert.equal(
    refusedCompetitor.status,
    2,
    refusedCompetitor.stdout + refusedCompetitor.stderr,
  );
  assert.equal((await lstat(mixedFinal, { bigint: true })).ino, competing.ino);
  assert.deepEqual(await readdir(mixedFinal), []);
  assert.deepEqual(await readFile(f.ledger), terminal);
  await rmdir(mixedFinal);

  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-paired-named-placement-stream-write",
      action: "kill",
    }),
    { mode: 0o600 },
  );
  const partial = acceptMixed();
  assert.equal(partial.signal, "SIGKILL", partial.stdout + partial.stderr);
  await unlink(f.checkpoint);
  const partialLedger = await readFile(f.ledger);
  assert.deepEqual(partialLedger.subarray(0, terminal.length), terminal);
  const partialRecords = await f.records();
  const retainedPairedIntent = partialRecords.find(
    (row) =>
      row.kind === "native-named-placement-intent" &&
      row.binding.requestId === "mixed-donor",
  );
  assert.deepEqual(retainedPairedIntent, actualMixed);
  const pairedStageClaim = partialRecords.find(
    (row) => row.kind === "stage-claimed" && row.requestId === "mixed-donor",
  );
  assert.ok(pairedStageClaim?.kind === "stage-claimed");
  const mixedStage = join(catalog, "staging", pairedStageClaim.attemptId);
  const stagedPairLeaf = join(mixedStage, "paired.pdf");
  const partialFile = await epoch(stagedPairLeaf);
  const partialBytes = await readFile(stagedPairLeaf);
  assert.ok(partialBytes.length > 0 && partialBytes.length < streamBody.length);
  assert.deepEqual(partialBytes, streamBody.subarray(0, partialBytes.length));
  assert.equal(readAttribute(stagedPairLeaf, quarantineName).status, 1);
  assert.equal(readAttribute(stagedPairLeaf, lastUseName).status, 1);
  await assert.rejects(lstat(mixedFinal), { code: "ENOENT" });

  const retryArgs = [host, "retry-named-placement", "--request", "mixed-donor"];
  const retryMixed = () =>
    f.command([...retryArgs, "--preserve-paired-source-metadata"]);
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-named-placement-quarantine",
      action: "kill",
    }),
    { mode: 0o600 },
  );
  const pending = retryMixed();
  assert.equal(pending.signal, "SIGKILL", pending.stdout + pending.stderr);
  await unlink(f.checkpoint);
  const pendingLedger = await readFile(f.ledger);
  assert.deepEqual(
    pendingLedger.subarray(0, partialLedger.length),
    partialLedger,
  );
  const pendingRecords = await f.records();
  requireAttribute(stagedPairLeaf, quarantineName, quarantine);
  assert.equal(readAttribute(stagedPairLeaf, lastUseName).status, 1);
  const pairedLeafObservation = await epoch(stagedPairLeaf);
  assert.equal(pairedLeafObservation.steady.ino, partialFile.steady.ino);
  assert.equal(
    String(pairedLeafObservation.steady.mtimeNs),
    paired.sourceMtimeNs,
  );
  assert.deepEqual(await readFile(stagedPairLeaf), streamBody);
  await assert.rejects(lstat(mixedFinal), { code: "ENOENT" });
  assert.equal(
    pendingRecords.some(
      (row) =>
        row.kind === "native-named-placement-ready" &&
        row.intentSha256 === digest(actualMixed),
    ),
    false,
  );

  const retryWithoutScope = f.command(retryArgs);
  assert.equal(
    retryWithoutScope.status,
    2,
    retryWithoutScope.stdout + retryWithoutScope.stderr,
  );
  assert.equal(JSON.parse(retryWithoutScope.stdout).code, "unsupported-effect");
  assert.deepEqual(await readFile(f.ledger), pendingLedger);
  assert.deepEqual(await epoch(stagedPairLeaf), pairedLeafObservation);

  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-exclusive-promote",
      action: "kill",
    }),
    { mode: 0o600 },
  );
  const promoted = retryMixed();
  assert.equal(promoted.signal, "SIGKILL", promoted.stdout + promoted.stderr);
  await unlink(f.checkpoint);
  await assert.rejects(lstat(mixedStage), { code: "ENOENT" });
  assert.equal(
    String((await lstat(mixedFinal, { bigint: true })).ino),
    pairedStageClaim.stage.object.inode,
  );
  const pairedFinalLeaf = join(target, mixedPairPath);
  assert.deepEqual(
    (await epoch(pairedFinalLeaf)).steady,
    pairedLeafObservation.steady,
  );
  requireAttribute(pairedFinalLeaf, quarantineName, quarantine);
  requireAttribute(pairedFinalLeaf, lastUseName, lastUse);
  assert.equal(sha256(await readFile(pairedFinalLeaf)), sha256(streamBody));
  assert.equal(
    sha256(await readFile(join(target, mixedOrdinaryPath))),
    sha256(Buffer.from(`Synthetic custody specimen ${mixedOrdinaryPath}`)),
  );
  const pairSettled = retryMixed();
  assert.equal(pairSettled.status, 0, pairSettled.stdout + pairSettled.stderr);
  const pairResult = JSON.parse(pairSettled.stdout);
  assert.equal(pairResult.kind, "settled-named-subtree");
  assert.equal(pairResult.members.length, 2);
  assert.deepEqual(pairResult.effects, ["named-placement-completion-recorded"]);
  const afterPairedSettlement = await readFile(f.ledger);
  const settledEpoch = await epoch(pairedFinalLeaf);
  const retrySettledPair = retryMixed();
  assert.equal(
    retrySettledPair.status,
    0,
    retrySettledPair.stdout + retrySettledPair.stderr,
  );
  assert.deepEqual(JSON.parse(retrySettledPair.stdout), {
    ...pairResult,
    replayed: true,
    effects: [],
  });
  const inspectPaired = f.command([
    host,
    "inspect-named-placement",
    "--request",
    "mixed-donor",
    "--settlement-sha256",
    pairResult.settlementSha256,
  ]);
  assert.equal(
    inspectPaired.status,
    0,
    inspectPaired.stdout + inspectPaired.stderr,
  );
  assert.deepEqual(
    JSON.parse(inspectPaired.stdout).members,
    pairResult.members,
  );
  assert.deepEqual(await epoch(pairedFinalLeaf), settledEpoch);
  assert.deepEqual(await readFile(f.ledger), afterPairedSettlement);

  const { bundle } = publicationFixture();
  const pairedBundle: Contract9NamedArtifactBundle = {
    ...bundle,
    $schema: "urn:academic-os:publication-bundle:4",
    schemaVersion: 4,
    namedArtifactPlacements: [
      {
        requestId: "ordinary-donor",
        settlementSha256: settlement.settlementSha256,
      },
      {
        requestId: "mixed-donor",
        settlementSha256: pairResult.settlementSha256,
      },
    ],
  };
  const pairedBundlePath = join(f.root, "inputs", "paired-generation.json");
  await writeFile(pairedBundlePath, encodePublication(pairedBundle), {
    mode: 0o600,
  });
  const published = f.command([
    host,
    "publish-generation",
    "--candidate",
    candidateId,
    "--request",
    "paired-generation",
    "--bundle",
    pairedBundlePath,
    "--expect-absent",
  ]);
  assert.equal(published.status, 0, published.stdout + published.stderr);
  assert.equal(JSON.parse(published.stdout).kind, "published");
  const readPublication = f.command([
    join(f.extracted, "publication.mjs"),
    "inspect-candidate",
    "--candidate",
    candidateId,
  ]);
  assert.equal(
    readPublication.status,
    0,
    readPublication.stdout + readPublication.stderr,
  );
  const selected = readControls({
    moduleCode: identity.moduleCode,
    files: JSON.parse(readPublication.stdout).files.map(
      ({
        path,
        bytes,
      }: {
        path: string;
        bytes: Parameters<typeof thawBytes>[0];
      }) => ({ kind: "file", path, bytes: thawBytes(bytes) }),
    ),
  });
  assert.equal(selected.kind, "canonical");
  assert.equal(selected.shape.head.contractVersion, 9);
  assert.equal(selected.controls.length, 18);
  const selectedEvidence = selected.controls.find(
    ({ role }) => role === "evidence",
  )?.value;
  assert.ok(
    selectedEvidence &&
      "role" in selectedEvidence &&
      selectedEvidence.role === "evidence",
  );
  for (const path of [mixedPairPath, mixedOrdinaryPath])
    assert.ok(
      selectedEvidence.entries.some(
        ({ locator }) =>
          locator.kind === "module-file" && locator.path === path,
      ),
    );
  assert.deepEqual(await epoch(pairedFinalLeaf), settledEpoch);
});
