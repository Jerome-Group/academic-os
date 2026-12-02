import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import type { Contract9NamedArtifactBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import type {
  CompileResult,
  InstalledReleaseAnchor,
  SnapshotPacket,
} from "../../src/controls/generated/module-verification-1.js";
import { readControls } from "../../src/controls/read-controls.js";
import { validateSupportedModuleData } from "../../src/controls/schema-registry.js";
import {
  digest,
  encodePublication,
  freezeBytes,
  sha256,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import type { ApprovalBinding } from "../../src/controls-publication/generated/native-artifact-plan-acceptance-3.js";
import {
  parseBytes,
  validateAcquisitionResult,
  validateCreateResult,
  validateInspectResult,
  validateNamedPlacementBinding,
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import { compileNativeArtifactPlan } from "../../src/migration/native-artifact-plan/compile.js";
import type { SourceMember } from "../../src/migration/native-artifact-plan/input.js";
import {
  binding,
  logicalFile,
  parseVerification,
} from "../../src/module-verification/packets.js";
import { compareNames } from "../../src/naming/unicode.js";
import { artifact, request } from "../naming/fixtures.js";
import { fixture, raw } from "./native-policy-fixture.js";
import { publicationFixture } from "./fixtures.js";

test("prepares successive named placements and resumes a streamed member and both promotion barriers", {
  skip: process.platform !== "darwin",
  timeout: 600_000,
}, async (t) => {
  const f = await fixture("named-placement-preparation");
  t.diagnostic(`Retained named placement preparation fixture ${f.root}`);
  const host = join(f.host, "publication.mjs");
  const extracted = join(f.extracted, "publication.mjs");
  const original = sha256(Buffer.from("synthetic historical template"));
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const key = publicKey.export({ type: "spki", format: "der" });
  const registration = await f.run("register", {
    ...f.registrationInput,
    namedPlacementApprovalSpkiHex: key.toString("hex"),
  });
  assert.equal(registration.status, 0, JSON.stringify(registration.value));
  const registrationDigest = registration.value.registrationDigest;
  assert.equal(typeof registrationDigest, "string");
  const installed = await f.run("install-native-source-policy", {
    requestId: "named-source-policy",
    deploymentRegistrationDigest: registrationDigest,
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
  const filename = "Synthetic_Source_1.pdf";
  const second = "Synthetic_Source_2.pdf";
  const third = "Synthetic_Source_3.pdf";
  const directName = "Standalone Évidence.pdf";
  const unsupportedName = "Unsupported donor mode.pdf";
  const deepBytes = 55_305_035;
  const deepLargest = 9 * 1024 * 1024 + 27;
  const largeMemberIndex = 22;
  const average = Math.floor((deepBytes - deepLargest) / 23);
  const remainder = deepBytes - deepLargest - average * 23;
  const deepBodies = Array.from(
    { length: 24 },
    (_, index) =>
      [
        index < 22
          ? `archive/raw/material/Résumé/Source_${index + 4}.pdf`
          : `90 Resources/Reference Packs/Références/Retained/Source_${index + 4}.pdf`,
        index === largeMemberIndex
          ? deepLargest
          : average +
            (index - (index > largeMemberIndex ? 1 : 0) < remainder ? 1 : 0),
        index + 8,
      ] as const,
  );
  const sourceBodies = [
    [`issued/originals/${filename}`, 683_249, 5],
    [`notes/retained/${second}`, 346_171, 6],
    [`notes/retained/${third}`, 1_169_050, 7],
    ...deepBodies,
    [directName, 4000, 4],
    [unsupportedName, 4000, 9],
  ] as const;
  const directories = new Set([""]);
  for (const [name] of sourceBodies) {
    const path = name.split("/");
    for (let depth = 1; depth < path.length; depth++)
      directories.add(path.slice(0, depth).join("/"));
  }
  for (const name of [...directories].slice(1))
    await mkdir(join(f.source, name), { mode: 0o700 });
  const sharedDonorDir = "archive/raw/material/Résumé";
  await chmod(join(f.source, sharedDonorDir), 0o755);
  const wideDonorPath = deepBodies[0]?.[0];
  assert.ok(wideDonorPath);
  const files = [];
  for (const [name, size, fill] of sourceBodies) {
    const bytes = Buffer.alloc(size, fill);
    await writeFile(join(f.source, name), bytes, { mode: 0o600 });
    if (name === wideDonorPath) await chmod(join(f.source, name), 0o644);
    if (name === unsupportedName) await chmod(join(f.source, name), 0o640);
    files.push({
      kind: "regular" as const,
      pathHex: Buffer.from(name).toString("hex"),
      byteLength: bytes.byteLength,
      byteSha256: sha256(bytes),
    });
  }
  const [one, two, three, ...remaining] = files;
  const direct = remaining.at(-2);
  const unsupported = remaining.at(-1);
  assert.ok(one && two && three && direct && unsupported);
  const directSource = direct;
  const unsupportedSource = unsupported;
  const deep = remaining.slice(0, -2);
  const named = one;
  const other = two;
  const thirdMember = three;
  const members: SourceMember[] = [...directories].map((name) => ({
    kind: "directory",
    pathHex: Buffer.from(name).toString("hex"),
  }));
  members.push(...files);
  members.sort((a, b) => compareNames(a.pathHex, b.pathHex));

  const copy = f.command([
    host,
    "create-native-source",
    "--source-key",
    "private-one",
    "--request",
    "named-source-acquisition",
  ]);
  assert.equal(copy.status, 0, copy.stdout + copy.stderr);
  const admitted = parseBytes(
    Buffer.from(copy.stdout),
    validateAcquisitionResult,
  );
  if (admitted.kind !== "admitted") assert.fail(copy.stdout);
  const sourceCandidateId = admitted.candidateId;
  const created = f.command([
    host,
    "create-generated-candidate",
    "--request",
    "named-genesis",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(created.status, 0, created.stdout + created.stderr);
  const candidate = parseBytes(
    Buffer.from(created.stdout),
    validateCreateResult,
  );
  if (candidate.kind !== "created") assert.fail(created.stdout);
  const destinationCandidateId = candidate.candidate.candidateId;
  const { identity } = publicationFixture();

  async function inputs(
    profile:
      | "singleton"
      | "shared"
      | "subtree"
      | "deep"
      | "direct"
      | "unsupported",
  ) {
    const source = {
      rootId: original,
      admissionSha256: original,
      receiptSha256: original,
      preservationPolicySha256: digest({
        schema: "native-artifact-plan-preservation-policy/1",
        policy: "darwin-native-provenance-accounted/1",
      }),
      manifestSha256: digest(members),
      members,
    };
    const destination = {
      rootId: digest("synthetic historical destination"),
      headSha256: null,
      occupiedPaths: [],
    };
    const first = artifact({
      source: { ...artifact().source, id: `source:${digest(named)}` },
    });
    const sequence = first.sequence;
    assert.equal(sequence.kind, "source");
    const sharedTop = profile === "shared";
    const secondArtifact = artifact({
      id: "artifact:two",
      source: {
        ...first.source,
        filename: second,
        id: `source:${digest(other)}`,
      },
      sequence: { ...sequence, token: "2" },
      destination: sharedTop
        ? first.destination
        : {
            ...first.destination,
            category: "tutorial",
            directory: "20 Tutorials",
          },
    });
    const thirdArtifact = artifact({
      id: "artifact:three",
      source: {
        ...first.source,
        filename: third,
        id: `source:${digest(thirdMember)}`,
      },
      sequence: { ...sequence, token: "3" },
      destination: {
        ...secondArtifact.destination,
        directory: "20 Tutorials/Workshop 3",
      },
    });
    const deepArtifacts = deep.slice(0, 22).map((member, index) =>
      artifact({
        id: `artifact:deep-${index}`,
        source: {
          ...first.source,
          filename: `Source_${index + 4}.pdf`,
          id: `source:${digest(member)}`,
        },
        sequence: { ...sequence, token: String(index + 4) },
        destination: {
          ...first.destination,
          category: "resource",
          directory: "90 Resources/Reference Packs/Références/Issued",
        },
      }),
    );
    const naming = {
      ...request(
        sharedTop
          ? [first, secondArtifact]
          : [first, secondArtifact, thirdArtifact, ...deepArtifacts],
      ),
      module: identity,
      targetContractVersion: 8,
    };
    const checkedRetention = sharedTop
      ? [thirdMember, ...deep, directSource, unsupportedSource]
      : [...deep.slice(22), directSource, unsupportedSource];
    const template = encodePublication({
      schemaVersion: 2,
      source,
      destination,
      naming,
      retain: checkedRetention.map((member) => ({
        pathHex: member.pathHex,
        reason: "unchanged-material",
        evidence: ["retain exact synthetic material"],
      })),
    });
    const compiled = compileNativeArtifactPlan(template, {
      sourceSha256: digest(source),
      destinationSha256: digest(destination),
    });
    assert.equal(compiled.outcome, "compiled", JSON.stringify(compiled));
    const selected =
      profile === "direct"
        ? directSource
        : profile === "unsupported"
          ? unsupportedSource
          : profile === "deep"
            ? deep[0]
            : profile === "subtree"
              ? other
              : named;
    assert.ok(selected);
    const operationOrdinal = compiled.plan.operations.findIndex(
      (op) =>
        (op.kind === "copy-regular" || op.kind === "copy-retained-regular") &&
        op.source.pathHex === selected.pathHex,
    );
    const operation = compiled.plan.operations[operationOrdinal];
    assert.ok(
      operation?.kind === "copy-regular" ||
        operation?.kind === "copy-retained-regular",
    );
    const approvalBinding = {
      encoding: "academic-os-native-artifact-plan-approval/1",
      scope: "isolated-genesis-acceptance-only",
      requestId: "synthetic-template",
      releaseDigest: original,
      catalog: { hostSha256: original, ledgerClaimSha256: original },
      packet: {
        byteLength: template.byteLength,
        byteSha256: sha256(template),
      },
      planVersion: 2,
      planSha256: compiled.planSha256,
      module: { id: identity.module, code: identity.moduleCode },
      source: {
        candidateId: `native-${original}`,
        admissionSha256: source.admissionSha256,
        receiptSha256: source.receiptSha256,
        copiedManifestSha256: original,
        observationSha256: digest(source),
      },
      destination: {
        candidateId: `candidate-${original}`,
        admissionSha256: original,
        observationSha256: original,
        projectionSha256: digest(destination),
        expectedHeadSha256: null,
      },
    } satisfies ApprovalBinding;
    const acceptance = encodePublication({
      schemaVersion: 3,
      kind: "native-artifact-plan-accepted",
      approvalBinding,
      approvalBindingSha256: digest(approvalBinding),
    });
    const packetPath = join(f.root, "inputs", `packet-${profile}.json`);
    const acceptancePath = join(f.root, "inputs", `acceptance-${profile}.json`);
    await writeFile(packetPath, template, { mode: 0o600 });
    await writeFile(acceptancePath, acceptance, { mode: 0o600 });
    return {
      packetPath,
      acceptancePath,
      templateSha: sha256(acceptance),
      operationOrdinal,
      operation,
      planSha: compiled.planSha256,
      plannedOperations: compiled.plan.operations,
    };
  }
  const solo = await inputs("singleton");
  const group = await inputs("shared");
  const subtree = await inputs("subtree");
  const lastSubtree = await inputs("deep");
  const directPlacement = await inputs("direct");
  const unsupportedPlacement = await inputs("unsupported");
  assert.equal(solo.templateSha, subtree.templateSha);
  assert.equal(solo.templateSha, lastSubtree.templateSha);
  const catalog = join(f.anchor, "academic-os-control-publication");
  const ownedPayload = join(
    catalog,
    "native-sources",
    sourceCandidateId,
    "payload",
  );
  const widenedDonors = [sharedDonorDir, wideDonorPath].map((path) =>
    join(ownedPayload, path),
  );
  async function retainedModeFacts(path: string) {
    const { ino, mode, uid, gid, ctimeNs, mtimeNs } = await lstat(path, {
      bigint: true,
    });
    return { ino, mode: mode & 0o777n, uid, gid, ctimeNs, mtimeNs };
  }
  const donorFacts = await Promise.all(widenedDonors.map(retainedModeFacts));
  assert.deepEqual(
    donorFacts.map(({ mode }) => mode),
    [0o755n, 0o644n],
  );
  const root = join(catalog, "candidates", destinationCandidateId);
  const originalEntries = await readdir(root);
  const ledger = await readFile(f.ledger);
  const operands = (
    chosen: typeof solo,
    pin = chosen.templateSha,
    requestId = "one-named-placement",
  ) => [
    "--request",
    requestId,
    "--candidate",
    destinationCandidateId,
    "--source-candidate",
    sourceCandidateId,
    "--packet",
    chosen.packetPath,
    "--template-acceptance",
    chosen.acceptancePath,
    "--template-acceptance-sha256",
    pin,
    "--operation",
    String(chosen.operationOrdinal),
    "--operation-sha256",
    digest(chosen.operation),
  ];
  function prepare(
    entry: string,
    chosen: typeof solo,
    pin = chosen.templateSha,
  ) {
    return f.command([
      entry,
      "prepare-named-placement",
      ...operands(chosen, pin),
    ]);
  }
  const unsupportedPreview = f.command([
    host,
    "prepare-named-placement",
    ...operands(
      unsupportedPlacement,
      unsupportedPlacement.templateSha,
      "unsupported-donor-mode",
    ),
    "--subtree",
  ]);
  assert.equal(
    unsupportedPreview.status,
    2,
    unsupportedPreview.stdout + unsupportedPreview.stderr,
  );
  assert.equal(
    JSON.parse(unsupportedPreview.stdout).code,
    "unsupported-effect",
  );
  assert.deepEqual(await readFile(f.ledger), ledger);
  assert.deepEqual(await readdir(root), originalEntries);
  const prepared = prepare(host, solo);
  assert.equal(prepared.status, 0, prepared.stdout + prepared.stderr);
  const result = JSON.parse(prepared.stdout);
  assert.equal(result.kind, "named-placement-preflighted");
  assert.equal(result.authority, "unadmitted");
  assert.deepEqual(result.effects, []);
  assert.ok(validateNamedPlacementBinding(result.binding));
  assert.equal(result.bindingSha256, digest(result.binding));
  assert.equal(result.binding.authority.registrationSha256, registrationDigest);
  assert.equal(result.binding.authority.approvalKeySha256, sha256(key));
  assert.equal(result.binding.sourceReceiptSha256, admitted.receipt.sha256);
  assert.equal(result.binding.operationSha256, digest(solo.operation));
  assert.deepEqual(
    result.binding.destinationPath,
    solo.operation.destinationPath.split("/"),
  );
  assert.notEqual(result.binding.planSha256, solo.planSha);
  assert.equal(
    sha256(thawBytes(result.packet)),
    result.binding.packet.byteSha256,
  );
  const repeated = prepare(extracted, solo);
  assert.equal(repeated.status, 0, repeated.stdout + repeated.stderr);
  assert.deepEqual(JSON.parse(repeated.stdout), result);

  const unbound = prepare(host, solo, original);
  assert.equal(unbound.status, 2, unbound.stdout + unbound.stderr);
  assert.equal(JSON.parse(unbound.stdout).code, "evidence-mismatch");
  const shared = prepare(host, group);
  assert.equal(shared.status, 2, shared.stdout + shared.stderr);
  assert.equal(JSON.parse(shared.stdout).code, "unsupported-effect");
  assert.deepEqual(await readFile(f.ledger), ledger);
  assert.deepEqual(await readdir(root), originalEntries);

  const approvalPath = join(f.root, "inputs", "named-approval.json");
  function permit(key: typeof privateKey) {
    return encodePublication({
      schemaVersion: 3,
      kind: "native-named-placement-intent",
      binding: result.binding,
      packet: result.packet,
      signatureBase64: sign(
        null,
        encodePublication(result.binding),
        key,
      ).toString("base64"),
    });
  }
  function apply() {
    return f.command([
      host,
      "apply-named-placement",
      ...operands(solo),
      "--approval",
      approvalPath,
    ]);
  }
  await writeFile(
    approvalPath,
    permit(generateKeyPairSync("ed25519").privateKey),
    { mode: 0o600 },
  );
  const bad = apply();
  assert.equal(bad.status, 2, bad.stdout + bad.stderr);
  assert.equal(JSON.parse(bad.stdout).code, "evidence-mismatch");
  assert.deepEqual(await readFile(f.ledger), ledger);
  const exactApproval = permit(privateKey);
  await writeFile(approvalPath, exactApproval, { mode: 0o600 });
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "before-exclusive-promote", action: "kill" }),
    { mode: 0o600 },
  );
  const beforeMove = apply();
  assert.equal(
    beforeMove.signal,
    "SIGKILL",
    beforeMove.stdout + beforeMove.stderr,
  );
  assert.deepEqual(await readdir(root), originalEntries);
  const retained = await f.records();
  const reservation = retained.find(
    (row) => row.kind === "stage-claimed" && row.purpose === "named-placement",
  );
  if (reservation?.kind !== "stage-claimed")
    assert.fail("Missing stage claim.");
  const ready = retained.find(
    (row) => row.kind === "native-named-placement-ready",
  );
  if (ready?.kind !== "native-named-placement-ready")
    assert.fail("Missing ready record.");
  assert.equal(ready.intentSha256, sha256(exactApproval));
  const [top, middle, leaf] = result.binding.destinationPath;
  const oldStage = join(catalog, "staging", reservation.attemptId);
  const stagedFile = join(oldStage, middle, leaf);
  const stagedStat = await lstat(stagedFile, { bigint: true });
  const beforeRetry = await readFile(f.ledger);
  const competing = f.command([
    host,
    "create-generated-candidate",
    "--request",
    "different-candidate",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(competing.status, 2, competing.stdout + competing.stderr);
  assert.equal(JSON.parse(competing.stdout).kind, "recovery-required");
  assert.deepEqual(await readFile(f.ledger), beforeRetry);

  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "after-exclusive-promote", action: "kill" }),
    { mode: 0o600 },
  );
  const retry = () =>
    f.command([
      extracted,
      "retry-named-placement",
      "--request",
      "one-named-placement",
    ]);
  const moved = retry();
  assert.equal(moved.signal, "SIGKILL", moved.stdout + moved.stderr);
  await unlink(f.checkpoint);
  await assert.rejects(lstat(oldStage), { code: "ENOENT" });
  const finalFile = join(root, top, middle, leaf);
  assert.equal((await lstat(finalFile, { bigint: true })).ino, stagedStat.ino);
  assert.deepEqual(await readFile(f.ledger), beforeRetry);
  const completed = retry();
  assert.equal(completed.status, 0, completed.stdout + completed.stderr);
  const settlement = JSON.parse(completed.stdout);
  assert.equal(settlement.kind, "settled-named-placement");
  assert.deepEqual(settlement.operation, solo.operation);
  assert.deepEqual(settlement.effects, ["named-placement-completion-recorded"]);
  assert.equal(settlement.file.claim.object.inode, String(stagedStat.ino));
  assert.equal(settlement.file.modifiedNs, result.binding.sourceMtimeNs);
  assert.equal(sha256(await readFile(finalFile)), one.byteSha256);
  const finalLedger = await readFile(f.ledger);
  const read = f.command([
    extracted,
    "inspect-named-placement",
    "--request",
    "one-named-placement",
    "--settlement-sha256",
    settlement.settlementSha256,
  ]);
  assert.equal(read.status, 0, read.stdout + read.stderr);
  const { effects: _effects, replayed: _replayed, ...bound } = settlement;
  assert.deepEqual(JSON.parse(read.stdout), { ...bound, effects: [] });
  const cold = retry();
  assert.equal(cold.status, 0, cold.stdout + cold.stderr);
  assert.deepEqual(JSON.parse(cold.stdout), {
    ...bound,
    effects: [],
    replayed: true,
  });
  assert.deepEqual(await readFile(f.ledger), finalLedger);

  const groupRequest = "two-member-subtree";
  const groupArgs = [
    ...operands(subtree, subtree.templateSha, groupRequest),
    "--subtree",
  ];
  const groupPrepared = f.command([
    host,
    "prepare-named-placement",
    ...groupArgs,
  ]);
  assert.equal(
    groupPrepared.status,
    0,
    groupPrepared.stdout + groupPrepared.stderr,
  );
  const groupPreview = JSON.parse(groupPrepared.stdout);
  assert.equal(groupPreview.kind, "named-subtree-preflighted");
  assert.equal(groupPreview.authority, "unadmitted");
  assert.deepEqual(groupPreview.effects, []);
  assert.equal(
    groupPreview.binding.priorSettlementsSha256,
    digest([
      {
        requestId: "one-named-placement",
        settlementSha256: settlement.settlementSha256,
      },
    ]),
  );
  assert.equal(groupPreview.binding.destinationTop, "20 Tutorials");
  assert.deepEqual(
    groupPreview.binding.members.map(
      (member: { body: { byteLength: number } }) => member.body.byteLength,
    ),
    subtree.plannedOperations.flatMap((operation) =>
      operation.kind === "copy-regular" &&
      operation.destinationPath.startsWith("20 Tutorials/")
        ? [operation.source.byteLength]
        : [],
    ),
  );
  assert.equal(groupPreview.binding.planSha256, result.binding.planSha256);
  assert.deepEqual(
    groupPreview.binding.members.map(
      (member: { operationOrdinal: number; operationSha256: string }) => ({
        ordinal: member.operationOrdinal,
        sha256: member.operationSha256,
      }),
    ),
    subtree.plannedOperations.flatMap((operation, ordinal) =>
      operation.kind === "copy-regular" &&
      operation.destinationPath.startsWith("20 Tutorials/")
        ? [{ ordinal, sha256: digest(operation) }]
        : [],
    ),
  );
  const groupApproval = join(f.root, "inputs", "group-approval.json");
  async function saveGroupPermit(
    binding: unknown,
    path = groupApproval,
    packet: unknown = groupPreview.packet,
  ) {
    await writeFile(
      path,
      encodePublication({
        schemaVersion: 3,
        kind: "native-named-placement-intent",
        binding,
        packet,
        signatureBase64: sign(
          null,
          encodePublication(binding),
          privateKey,
        ).toString("base64"),
      }),
      { mode: 0o600 },
    );
  }
  const applyGroup = () =>
    f.command([
      host,
      "apply-named-placement",
      ...groupArgs,
      "--approval",
      groupApproval,
    ]);
  await saveGroupPermit({
    ...groupPreview.binding,
    members: groupPreview.binding.members.slice(0, 1),
  });
  const incomplete = applyGroup();
  assert.equal(incomplete.status, 2, incomplete.stdout + incomplete.stderr);
  assert.equal(JSON.parse(incomplete.stdout).code, "evidence-mismatch");
  assert.deepEqual(await readFile(f.ledger), finalLedger);
  const groupTop = join(root, groupPreview.binding.destinationTop);
  await assert.rejects(lstat(groupTop), { code: "ENOENT" });

  await saveGroupPermit(groupPreview.binding);
  const groupRetry = () =>
    f.command([extracted, "retry-named-placement", "--request", groupRequest]);
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "before-exclusive-promote", action: "kill" }),
    { mode: 0o600 },
  );
  const groupBefore = applyGroup();
  assert.equal(
    groupBefore.signal,
    "SIGKILL",
    groupBefore.stdout + groupBefore.stderr,
  );
  await assert.rejects(lstat(groupTop), { code: "ENOENT" });
  const groupClaim = (await f.records()).find(
    (row) => row.kind === "stage-claimed" && row.requestId === groupRequest,
  );
  if (groupClaim?.kind !== "stage-claimed")
    assert.fail("Missing group stage claim.");
  const priorGroupLedger = await readFile(f.ledger);
  assert.deepEqual(
    priorGroupLedger.subarray(0, finalLedger.length),
    finalLedger,
  );
  const groupStage = join(catalog, "staging", groupClaim.attemptId);
  const stagedInodes: bigint[] = [];
  for (const { destinationPath } of groupPreview.binding.members)
    stagedInodes.push(
      (
        await lstat(join(groupStage, ...destinationPath.slice(1)), {
          bigint: true,
        })
      ).ino,
    );
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "after-exclusive-promote", action: "kill" }),
    { mode: 0o600 },
  );
  const groupMoved = groupRetry();
  assert.equal(
    groupMoved.signal,
    "SIGKILL",
    groupMoved.stdout + groupMoved.stderr,
  );
  await unlink(f.checkpoint);
  await assert.rejects(lstat(groupStage), { code: "ENOENT" });
  assert.deepEqual(await readFile(f.ledger), priorGroupLedger);
  const groupCompleted = groupRetry();
  assert.equal(
    groupCompleted.status,
    0,
    groupCompleted.stdout + groupCompleted.stderr,
  );
  const groupSettlement = JSON.parse(groupCompleted.stdout);
  assert.equal(groupSettlement.kind, "settled-named-subtree");
  assert.deepEqual(groupSettlement.effects, [
    "named-placement-completion-recorded",
  ]);
  for (const [index, { file }] of groupSettlement.members.entries()) {
    const path = join(root, ...file.path);
    const stat = await lstat(path, { bigint: true });
    assert.equal(stat.ino, stagedInodes[index]);
    assert.equal(
      stat.mtimeNs.toString(),
      groupPreview.binding.members[index].sourceMtimeNs,
    );
    assert.equal(sha256(await readFile(path)), file.body.byteSha256);
  }
  const settledGroupLedger = await readFile(f.ledger);
  const groupRead = f.command([
    extracted,
    "inspect-named-placement",
    "--request",
    groupRequest,
    "--settlement-sha256",
    groupSettlement.settlementSha256,
  ]);
  assert.equal(groupRead.status, 0, groupRead.stdout + groupRead.stderr);
  const {
    effects: _groupEffects,
    replayed: _groupReplayed,
    ...groupBound
  } = groupSettlement;
  assert.deepEqual(JSON.parse(groupRead.stdout), {
    ...groupBound,
    effects: [],
  });
  const groupCold = groupRetry();
  assert.equal(groupCold.status, 0, groupCold.stdout + groupCold.stderr);
  assert.deepEqual(JSON.parse(groupCold.stdout), {
    ...groupBound,
    effects: [],
    replayed: true,
  });
  const oldRead = f.command([
    extracted,
    "inspect-named-placement",
    "--request",
    "one-named-placement",
    "--settlement-sha256",
    settlement.settlementSha256,
  ]);
  assert.equal(oldRead.status, 0, oldRead.stdout + oldRead.stderr);
  assert.deepEqual(JSON.parse(oldRead.stdout), { ...bound, effects: [] });
  assert.deepEqual(await readFile(f.ledger), settledGroupLedger);
  assert.equal((await lstat(finalFile, { bigint: true })).ino, stagedStat.ino);
  const deepRequest = "twenty-four-member-subtree";
  const deepArgs = [
    ...operands(lastSubtree, lastSubtree.templateSha, deepRequest),
    "--subtree",
  ];
  const preparedDeep = f.command([
    host,
    "prepare-named-placement",
    ...deepArgs,
  ]);
  assert.equal(
    preparedDeep.status,
    0,
    preparedDeep.stdout + preparedDeep.stderr,
  );
  const deepPreview = JSON.parse(preparedDeep.stdout);
  const expectedDeep = lastSubtree.plannedOperations.flatMap(
    (operation, ordinal) =>
      (operation.kind === "copy-regular" ||
        operation.kind === "copy-retained-regular") &&
      operation.destinationPath.startsWith("90 Resources/")
        ? [{ ordinal, sha256: digest(operation) }]
        : [],
  );
  assert.equal(deepPreview.kind, "named-subtree-preflighted");
  assert.equal(expectedDeep.length, 24);
  assert.deepEqual(
    deepPreview.binding.members.map(
      (member: { operationOrdinal: number; operationSha256: string }) => ({
        ordinal: member.operationOrdinal,
        sha256: member.operationSha256,
      }),
    ),
    expectedDeep,
  );
  assert.equal(
    deepPreview.binding.priorSettlementsSha256,
    digest([
      {
        requestId: "one-named-placement",
        settlementSha256: settlement.settlementSha256,
      },
      {
        requestId: groupRequest,
        settlementSha256: groupSettlement.settlementSha256,
      },
    ]),
  );
  assert.deepEqual(await readFile(f.ledger), settledGroupLedger);
  const deepTop = join(root, "90 Resources");
  await assert.rejects(lstat(deepTop), { code: "ENOENT" });

  const deepApproval = join(f.root, "inputs", "deep-approval.json");
  await saveGroupPermit(deepPreview.binding, deepApproval, deepPreview.packet);
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-named-placement-stream-write",
      action: "kill",
    }),
    { mode: 0o600 },
  );
  const interruptedStream = f.command([
    host,
    "apply-named-placement",
    ...deepArgs,
    "--approval",
    deepApproval,
  ]);
  assert.equal(
    interruptedStream.signal,
    "SIGKILL",
    interruptedStream.stdout + interruptedStream.stderr,
  );
  await unlink(f.checkpoint);
  await assert.rejects(lstat(deepTop), { code: "ENOENT" });
  const prior = (await f.records()).filter(
    (row) => "requestId" in row && row.requestId === deepRequest,
  );
  const streamed = prior.find((row) => row.kind === "file-claimed");
  const stage = prior.find((row) => row.kind === "stage-claimed");
  if (streamed?.kind !== "file-claimed" || stage?.kind !== "stage-claimed")
    assert.fail("Missing interrupted stream's owned stage claims.");
  assert.equal(streamed.planned.byteLength, deepLargest);
  const partial = join(
    catalog,
    "staging",
    stage.attemptId,
    ...streamed.path.split("/").slice(1),
  );
  const partialStat = await lstat(partial, { bigint: true });
  assert(partialStat.size > 0 && partialStat.size < BigInt(deepLargest));
  const originalPrefix = await readFile(partial);
  const deepApply = f.command([
    extracted,
    "retry-named-placement",
    "--request",
    deepRequest,
  ]);
  assert.equal(deepApply.status, 0, deepApply.stdout + deepApply.stderr);
  const deepSettlement = JSON.parse(deepApply.stdout);
  assert.equal(deepSettlement.kind, "settled-named-subtree");
  assert.deepEqual(deepSettlement.effects, [
    "named-subtree-promoted",
    "named-placement-completion-recorded",
  ]);
  const completedLarge = join(root, ...streamed.path.split("/"));
  assert.equal(
    (await lstat(completedLarge, { bigint: true })).ino,
    partialStat.ino,
  );
  assert.deepEqual(
    (await readFile(completedLarge)).subarray(0, originalPrefix.length),
    originalPrefix,
  );
  assert.equal(deepSettlement.members.length, 24);
  assert.equal(
    deepSettlement.members.filter(
      ({ operation }: { operation: { kind: string } }) =>
        operation.kind === "copy-retained-regular",
    ).length,
    2,
  );
  const deepClaim = (await f.records()).find(
    (row) => row.kind === "stage-claimed" && row.requestId === deepRequest,
  );
  if (deepClaim?.kind !== "stage-claimed")
    assert.fail("Missing deep stage claim.");
  assert.equal(
    String((await lstat(deepTop, { bigint: true })).ino),
    deepClaim.stage.object.inode,
  );
  assert.equal((await lstat(deepTop, { bigint: true })).mode & 0o777n, 0o700n);
  await assert.rejects(lstat(join(catalog, "staging", deepClaim.attemptId)), {
    code: "ENOENT",
  });
  for (const [
    index,
    { operation, operationSha256, file },
  ] of deepSettlement.members.entries()) {
    const stat = await lstat(join(root, ...file.path), { bigint: true });
    assert.equal(stat.mode & 0o777n, 0o600n);
    assert.equal(file.path.length, 5);
    assert.equal(operationSha256, expectedDeep[index]?.sha256);
    assert.equal(digest(operation), operationSha256);
    assert.equal(String(stat.ino), file.claim.object.inode);
    assert.equal(stat.size.toString(), String(file.body.byteLength));
    assert.equal(
      stat.mtimeNs.toString(),
      deepPreview.binding.members[index].sourceMtimeNs,
    );
    assert.equal(
      sha256(await readFile(join(root, ...file.path))),
      file.body.byteSha256,
    );
  }
  assert.equal(
    deepSettlement.members.reduce(
      (sum: number, { file }: { file: { body: { byteLength: number } } }) =>
        sum + file.body.byteLength,
      0,
    ),
    deepBytes,
  );
  assert.equal(
    Math.max(
      ...deepSettlement.members.map(
        ({ file }: { file: { body: { byteLength: number } } }) =>
          file.body.byteLength,
      ),
    ),
    deepLargest,
  );
  const deepLedger = await readFile(f.ledger);
  assert.deepEqual(
    deepLedger.subarray(0, settledGroupLedger.length),
    settledGroupLedger,
  );
  const deepRead = f.command([
    extracted,
    "inspect-named-placement",
    "--request",
    deepRequest,
    "--settlement-sha256",
    deepSettlement.settlementSha256,
  ]);
  assert.equal(deepRead.status, 0, deepRead.stdout + deepRead.stderr);
  const {
    effects: _deepEffects,
    replayed: _deepReplayed,
    ...deepBound
  } = deepSettlement;
  assert.deepEqual(JSON.parse(deepRead.stdout), {
    ...deepBound,
    effects: [],
  });
  const deepRetry = f.command([
    extracted,
    "retry-named-placement",
    "--request",
    deepRequest,
  ]);
  assert.equal(deepRetry.status, 0, deepRetry.stdout + deepRetry.stderr);
  assert.deepEqual(JSON.parse(deepRetry.stdout), {
    ...deepBound,
    effects: [],
    replayed: true,
  });
  assert.deepEqual(await readFile(f.ledger), deepLedger);
  const directRequest = "standalone-retained-file";
  const directArgs = [
    ...operands(directPlacement, directPlacement.templateSha, directRequest),
    "--subtree",
  ];
  const directPrepared = f.command([
    host,
    "prepare-named-placement",
    ...directArgs,
  ]);
  assert.equal(
    directPrepared.status,
    0,
    directPrepared.stdout + directPrepared.stderr,
  );
  const directPreview = JSON.parse(directPrepared.stdout);
  assert.equal(directPreview.kind, "named-subtree-preflighted");
  assert.equal(directPreview.binding.members.length, 1);
  assert.deepEqual(directPreview.binding.members[0].destinationPath, [
    directName,
  ]);
  assert.equal(
    directPreview.binding.members[0].operationSha256,
    digest(directPlacement.operation),
  );
  const directFile = join(root, directName);
  await assert.rejects(lstat(directFile), { code: "ENOENT" });
  assert.deepEqual(await readFile(f.ledger), deepLedger);
  const directApproval = join(f.root, "inputs", "direct-approval.json");
  await saveGroupPermit(
    directPreview.binding,
    directApproval,
    directPreview.packet,
  );
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "after-exclusive-promote", action: "kill" }),
    { mode: 0o600 },
  );
  const movedDirect = f.command([
    host,
    "apply-named-placement",
    ...directArgs,
    "--approval",
    directApproval,
  ]);
  assert.equal(
    movedDirect.signal,
    "SIGKILL",
    movedDirect.stdout + movedDirect.stderr,
  );
  await unlink(f.checkpoint);
  const directStage = (await f.records()).find(
    (row) => row.kind === "stage-claimed" && row.requestId === directRequest,
  );
  if (directStage?.kind !== "stage-claimed")
    assert.fail("Missing direct stage claim.");
  assert.equal(directStage.stage.object.kind, "regular");
  const placedDirect = await lstat(directFile, { bigint: true });
  assert.equal(placedDirect.ino.toString(), directStage.stage.object.inode);
  await assert.rejects(lstat(join(catalog, "staging", directStage.attemptId)), {
    code: "ENOENT",
  });
  const directRetry = () =>
    f.command([extracted, "retry-named-placement", "--request", directRequest]);
  const directSettled = directRetry();
  assert.equal(
    directSettled.status,
    0,
    directSettled.stdout + directSettled.stderr,
  );
  const directResult = JSON.parse(directSettled.stdout);
  assert.equal(directResult.kind, "settled-named-subtree");
  assert.deepEqual(directResult.effects, [
    "named-placement-completion-recorded",
  ]);
  assert.equal(directResult.members[0].operation.kind, "copy-retained-regular");
  assert.deepEqual(directResult.members[0].file.path, [directName]);
  assert.equal(
    directResult.members[0].file.claim.location.rawNameBase64,
    Buffer.from(directName).toString("base64"),
  );
  assert.equal(sha256(await readFile(directFile)), directSource.byteSha256);
  assert.equal(
    (await lstat(directFile, { bigint: true })).ino,
    placedDirect.ino,
  );
  const ledgerAfterDirect = await readFile(f.ledger);
  const completedDirect = directRetry();
  assert.equal(
    completedDirect.status,
    0,
    completedDirect.stdout + completedDirect.stderr,
  );
  assert.deepEqual(JSON.parse(completedDirect.stdout), {
    ...directResult,
    effects: [],
    replayed: true,
  });
  assert.deepEqual(await readFile(f.ledger), ledgerAfterDirect);

  const deepArtifactOperation = lastSubtree.plannedOperations.findLast(
    (operation) =>
      operation.kind === "copy-regular" &&
      operation.destinationPath.startsWith("90 Resources/") &&
      operation.source.byteLength < 4_000_000,
  );
  assert.ok(deepArtifactOperation?.kind === "copy-regular");
  const { bundle } = publicationFixture("Synthetic private controls", 2);
  const artifactEvidence = {
    kind: "evidence",
    id: `evidence:named-placement:${digest(deepArtifactOperation)}`,
  } as const;
  const anchor = parseVerification<InstalledReleaseAnchor>(
    JSON.parse(
      await readFile(
        join(f.host, "src/module-verification/release/anchor.json"),
        "utf8",
      ),
    ),
    "InstalledReleaseAnchor",
  );
  const controls = bundle.controls.map((control) => {
    if (control.role !== "verification") return control;
    const value: unknown = JSON.parse(
      Buffer.from(thawBytes(control.bytes)).toString("utf8"),
    );
    assert.ok(
      validateSupportedModuleData(value) &&
        value.role === "verification" &&
        value.schemaVersion === 2,
    );
    return {
      ...control,
      bytes: freezeBytes(
        encodePublication({
          ...value,
          runtime: anchor.release,
          checks: [
            ...value.checks,
            {
              kind: "artifact",
              id: "verification-check:named-bytes",
              artifact: {
                kind: "artifact",
                id: deepArtifactOperation.classification.id,
              },
              requiredSources: [artifactEvidence],
            },
          ],
        }),
      ),
    };
  });
  const namedBundle = {
    ...bundle,
    controls,
    $schema: "urn:academic-os:publication-bundle:4",
    schemaVersion: 4,
    namedArtifactPlacements: [
      {
        requestId: "one-named-placement",
        settlementSha256: settlement.settlementSha256,
      },
      {
        requestId: groupRequest,
        settlementSha256: groupSettlement.settlementSha256,
      },
      {
        requestId: deepRequest,
        settlementSha256: deepSettlement.settlementSha256,
      },
      {
        requestId: directRequest,
        settlementSha256: directResult.settlementSha256,
      },
    ],
  } satisfies Contract9NamedArtifactBundle;
  const bundlePath = join(f.root, "inputs", "named-generation.json");
  async function publishNamed(
    requestId: string,
    proposal: unknown,
    entry = host,
  ) {
    await writeFile(bundlePath, encodePublication(proposal), { mode: 0o600 });
    return f.command([
      entry,
      "publish-generation",
      "--candidate",
      destinationCandidateId,
      "--request",
      requestId,
      "--bundle",
      bundlePath,
      "--expect-absent",
    ]);
  }

  const legacyPublication = await publishNamed(
    "named-generation-legacy",
    bundle,
  );
  assert.equal(
    legacyPublication.status,
    2,
    legacyPublication.stdout + legacyPublication.stderr,
  );
  assert.equal(JSON.parse(legacyPublication.stdout).code, "unsupported-effect");
  const mismatchedPublication = await publishNamed("named-generation-stale", {
    ...namedBundle,
    namedArtifactPlacements: [
      { requestId: "one-named-placement", settlementSha256: original },
      ...namedBundle.namedArtifactPlacements.slice(1),
    ],
  });
  assert.equal(
    mismatchedPublication.status,
    2,
    mismatchedPublication.stdout + mismatchedPublication.stderr,
  );
  assert.equal(
    JSON.parse(mismatchedPublication.stdout).code,
    "evidence-mismatch",
  );
  const incompletePublication = await publishNamed("named-generation-omitted", {
    ...namedBundle,
    namedArtifactPlacements: namedBundle.namedArtifactPlacements.slice(0, -1),
  });
  assert.equal(
    incompletePublication.status,
    2,
    incompletePublication.stdout + incompletePublication.stderr,
  );
  assert.equal(
    JSON.parse(incompletePublication.stdout).code,
    "evidence-mismatch",
  );
  assert.deepEqual(await readFile(f.ledger), ledgerAfterDirect);

  const published = await publishNamed("named-generation", namedBundle);
  assert.equal(published.status, 0, published.stdout + published.stderr);
  const report = parseBytes(
    Buffer.from(published.stdout),
    validatePublishResult,
  );
  if (report.kind !== "published") assert.fail(published.stdout);
  assert.equal(report.replayed, false);
  const selectedLedger = await readFile(f.ledger);
  const inspect = () =>
    f.command([
      extracted,
      "inspect-candidate",
      "--candidate",
      destinationCandidateId,
    ]);
  const inspected = inspect();
  assert.equal(inspected.status, 0, inspected.stdout + inspected.stderr);
  const current = parseBytes(
    Buffer.from(inspected.stdout),
    validateInspectResult,
  );
  if (current.kind !== "inspected") assert.fail(inspected.stdout);
  const selected = readControls({
    moduleCode: identity.moduleCode,
    files: current.files.map(({ path, bytes }) => ({
      kind: "file",
      path,
      bytes: thawBytes(bytes),
    })),
  });
  assert.equal(selected.kind, "canonical");
  assert.equal(selected.shape.head.contractVersion, 9);
  assert.equal(selected.controls.length, 18);
  const placed = selected.controls.find(
    ({ role }) => role === "artifacts",
  )?.value;
  assert.ok(placed && "role" in placed && placed.role === "artifacts");
  assert.equal(solo.operation.kind, "copy-regular");
  assert.equal(placed.sources[0]?.id, solo.operation.classification.source.id);
  assert.equal(placed.artifacts[0]?.path, solo.operation.destinationPath);
  assert.equal(placed.artifacts.length, 25);
  assert.equal(placed.sources.length, 25);
  const evidence = selected.controls.find(
    ({ role }) => role === "evidence",
  )?.value;
  assert.ok(evidence && "role" in evidence && evidence.role === "evidence");
  const namedEvidence = evidence.entries.filter(
    ({ locator }) => locator.kind === "module-file",
  );
  assert.equal(namedEvidence.length, 28);
  const placedPaths = new Set(
    namedEvidence.flatMap(({ locator }) =>
      locator.kind === "module-file" ? [locator.path] : [],
    ),
  );
  assert.equal(placedPaths.size, 28);
  assert.ok(
    namedEvidence.some(
      ({ locator, content }) =>
        locator.kind === "module-file" &&
        locator.path === directName &&
        content.kind === "known" &&
        content.value === directSource.byteSha256,
    ),
  );
  assert.ok(current.files.every(({ path }) => !placedPaths.has(path)));
  const replayed = await publishNamed(
    "named-generation",
    namedBundle,
    extracted,
  );
  assert.equal(replayed.status, 0, replayed.stdout + replayed.stderr);
  const replay = parseBytes(
    Buffer.from(replayed.stdout),
    validatePublishResult,
  );
  assert.deepEqual(replay, { ...report, replayed: true });
  assert.equal((await lstat(finalFile, { bigint: true })).ino, stagedStat.ino);
  assert.deepEqual(await readFile(f.ledger), selectedLedger);

  const verificationNode = process.versions.node.startsWith("24.")
    ? process.execPath
    : process.env.ACADEMIC_OS_VERIFICATION_NODE24;
  const generation = current.files.find(({ kind }) => kind === "generation");
  const preferences = namedBundle.dependencies.find(
    ({ kind }) => kind === "shared-preferences",
  );
  const placedArtifact = placed.artifacts.find(
    ({ id }) => id === deepArtifactOperation.classification.id,
  );
  assert.ok(generation && preferences && placedArtifact);
  const observation = logicalFile(
    placedArtifact.path,
    await readFile(join(root, placedArtifact.path)),
  );
  const packet = parseVerification<SnapshotPacket>(
    {
      protocol: "module-verification-observation/1",
      admission: {
        kind: "acquisition-handle/1",
        owner: "controls-publication",
        handle: destinationCandidateId,
        receipt: binding(encodePublication(report.receipt)),
        manifest: binding(thawBytes(generation.bytes)),
      },
      scope: {
        kind: "supplied-bytes",
        limitations: ["Isolated synthetic generated publication."],
      },
      selectedFiles: current.files
        .filter(({ kind }) => kind !== "retained-input")
        .map(({ path, bytes }) => ({ path, content: bytes })),
      observations: [
        {
          reference: { kind: "artifact", id: placedArtifact.id },
          role: "artifact",
          file: observation,
          origin: {
            kind: "direct",
            binding: binding(thawBytes(observation.content)),
          },
        },
        {
          reference: artifactEvidence,
          role: "source",
          file: observation,
          origin: {
            kind: "direct",
            binding: binding(thawBytes(observation.content)),
          },
        },
      ],
      acceptedDecisions: [],
      procedurePreferences: [
        { path: preferences.path, content: preferences.bytes },
      ],
    },
    "SnapshotPacket",
  );
  const admission = packet.admission;
  assert.ok(admission.kind === "acquisition-handle/1");
  const verificationInput = join(
    f.root,
    "inputs",
    "published-verification.json",
  );
  async function compileSelected(input: SnapshotPacket, status: number) {
    assert.ok(verificationNode);
    await writeFile(verificationInput, encodePublication(input), {
      mode: 0o600,
    });
    const result = spawnSync(
      verificationNode,
      [
        join(f.host, "src/cli.js"),
        "module",
        "verification",
        "compile",
        "--input",
        verificationInput,
      ],
      {
        encoding: "utf8",
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024,
      },
    );
    assert.equal(
      result.status,
      status,
      result.stderr || result.stdout.slice(0, 1024),
    );
    return parseVerification<CompileResult>(
      JSON.parse(result.stdout),
      "CompileResult",
      false,
    );
  }
  await t.test(
    "compiles an Artifact and Evidence from a selected multi-member subtree",
    { skip: verificationNode === undefined },
    async () => {
      const compilation = await compileSelected(packet, 0);
      assert.equal(compilation.kind, "compiled");
      assert.deepEqual(
        compilation.kit.plan.selectedHead,
        binding(thawBytes(current.selection.head)),
      );
      assert.deepEqual(
        compilation.kit.plan.selectedGeneration,
        binding(thawBytes(generation.bytes)),
      );
      assert.deepEqual(compilation.kit.plan.prerequisites, []);
      assert.deepEqual(
        await compileSelected(
          { ...packet, observations: packet.observations.toReversed() },
          0,
        ),
        compilation,
      );
      const [artifactObservation, evidenceObservation] = packet.observations;
      assert.ok(artifactObservation && evidenceObservation);
      const contradictory = logicalFile(
        observation.path,
        "Contradictory supplied bytes.",
      );
      const conflicting = await compileSelected(
        {
          ...packet,
          observations: [
            artifactObservation,
            {
              ...evidenceObservation,
              file: contradictory,
              origin: {
                kind: "direct",
                binding: binding(thawBytes(contradictory.content)),
              },
            },
          ],
        },
        2,
      );
      assert.equal(conflicting.kind, "refused");
      assert.equal(conflicting.refusal.kind, "binding-mismatch");
      assert.deepEqual(Object.keys(conflicting.refusal.observed).sort(), [
        "byteLength",
        "byteSha256",
      ]);
      const duplicate = await compileSelected(
        {
          ...packet,
          observations: [artifactObservation, artifactObservation],
        },
        2,
      );
      assert.equal(duplicate.kind, "refused");
      assert.equal(duplicate.refusal.kind, "malformed-packet");
      assert.match(
        duplicate.refusal.diagnostics[0],
        /Conflicting observation reference/u,
      );
      const wrongManifest = await compileSelected(
        {
          ...packet,
          admission: {
            ...admission,
            kind: "acquisition-handle/1",
            owner: "controls-publication",
            manifest: binding(Buffer.alloc(0)),
          },
        },
        2,
      );
      assert.equal(wrongManifest.kind, "refused");
      assert.equal(wrongManifest.refusal.kind, "stale-input");
      assert.equal(
        wrongManifest.refusal.subject,
        "selected-generation-manifest",
      );
      // The stale response contains only the expected and observed byte bindings.
      assert.deepEqual(Object.keys(wrongManifest.refusal.observed).sort(), [
        "byteLength",
        "byteSha256",
      ]);
      assert.deepEqual(await readFile(f.ledger), selectedLedger);
      const proof = {
        scope: "isolated synthetic selected publication",
        currentPublication: admission.receipt,
        selectedHead: compilation.kit.plan.selectedHead,
        selectedGeneration: compilation.kit.plan.selectedGeneration,
        namedArtifact: binding(thawBytes(observation.content)),
        exactArtifactEvidenceCoReference: true,
        conflictingAndDuplicateReferencesRefused: true,
        kit: compilation.kit.digest,
        verificationRelease: compilation.kit.plan.runtimeRelease,
        ledger: binding(selectedLedger),
      };
      await writeFile(
        join(f.root, "selected-verification-receipt.json"),
        encodePublication(proof),
        { mode: 0o600, flag: "wx" },
      );
    },
  );

  const retainedMember = deepSettlement.members.find(
    ({ operation }: { operation: { kind: string } }) =>
      operation.kind === "copy-retained-regular",
  );
  assert.ok(retainedMember);
  const retainedFile = join(root, ...retainedMember.file.path);
  const replacement = Buffer.from(await readFile(retainedFile));
  assert.ok(replacement.length > 0);
  replacement[0] = (replacement[0] ?? 0) ^ 0xff;
  await writeFile(retainedFile, replacement);
  const changed = inspect();
  assert.equal(changed.status, 2, changed.stdout + changed.stderr);
  assert.equal(JSON.parse(changed.stdout).code, "evidence-mismatch");
  if (verificationNode) {
    const staleCompilation = await compileSelected(packet, 2);
    assert.equal(staleCompilation.kind, "refused");
    assert.equal(staleCompilation.refusal.kind, "malformed-packet");
    assert.match(staleCompilation.refusal.diagnostics[0], /evidence-mismatch/u);
  }
  assert.deepEqual(await readFile(f.ledger), selectedLedger);
  for (const original of files) {
    const sourcePath = Buffer.from(original.pathHex, "hex").toString("utf8");
    assert.equal(
      sha256(await readFile(join(f.source, sourcePath))),
      original.byteSha256,
    );
  }
  assert.deepEqual(
    await Promise.all(widenedDonors.map(retainedModeFacts)),
    donorFacts,
  );
});

test("rechecks the signed Finder archive member before pending named placement promotion", {
  skip: process.platform !== "darwin",
  timeout: 240_000,
}, async (t) => {
  const f = await fixture("named-placement-pending-finder");
  t.diagnostic(`Retained pending Finder placement fixture ${f.root}`);
  const host = join(f.host, "publication.mjs");
  const cold = join(f.extracted, "publication.mjs");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const registration = await f.run("register", {
    ...f.registrationInput,
    namedPlacementApprovalSpkiHex: publicKey
      .export({ type: "spki", format: "der" })
      .toString("hex"),
  });
  assert.equal(registration.status, 0, JSON.stringify(registration.value));
  const installed = await f.run("install-native-source-policy", {
    requestId: "finder-archive-policy",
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

  const directories = ["", "20 Tutorials", "90 Resources"];
  for (const name of directories.slice(1))
    await mkdir(join(f.source, name), { mode: 0o700 });
  const first = "90 Resources/Before.pdf";
  const pending = "20 Tutorials/After.pdf";
  const finder = "20 Tutorials/.DS_Store";
  const sourceBodies = new Map([
    [first, Buffer.from("before placement")],
    [pending, Buffer.from("after placement")],
    [finder, Buffer.from("private Finder fixture")],
  ]);
  const members: SourceMember[] = directories.map((name) => ({
    kind: "directory",
    pathHex: Buffer.from(name).toString("hex"),
  }));
  for (const [name, body] of sourceBodies) {
    await writeFile(join(f.source, name), body, { flag: "wx", mode: 0o600 });
    members.push({
      kind: "regular",
      pathHex: Buffer.from(name).toString("hex"),
      byteLength: body.byteLength,
      byteSha256: sha256(body),
    });
  }
  members.sort((a, b) => compareNames(a.pathHex, b.pathHex));

  const copy = f.command([
    host,
    "create-native-source",
    "--source-key",
    "private-one",
    "--request",
    "finder-archive-source",
  ]);
  assert.equal(copy.status, 0, copy.stdout + copy.stderr);
  const admitted = parseBytes(
    Buffer.from(copy.stdout),
    validateAcquisitionResult,
  );
  if (admitted.kind !== "admitted") assert.fail(copy.stdout);
  const sourceCandidateId = admitted.candidateId;
  const created = f.command([
    host,
    "create-generated-candidate",
    "--request",
    "finder-archive-genesis",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(created.status, 0, created.stdout + created.stderr);
  const candidate = parseBytes(
    Buffer.from(created.stdout),
    validateCreateResult,
  );
  if (candidate.kind !== "created") assert.fail(created.stdout);
  const candidateId = candidate.candidate.candidateId;

  const legacy = sha256(Buffer.from("synthetic Finder archive template"));
  const source = {
    rootId: legacy,
    admissionSha256: legacy,
    receiptSha256: legacy,
    preservationPolicySha256: digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy: "darwin-native-provenance-accounted/1",
    }),
    manifestSha256: digest(members),
    members,
  };
  const destination = {
    rootId: digest("synthetic Finder archive destination"),
    headSha256: null,
    occupiedPaths: [],
  };
  const { identity } = publicationFixture();
  const template = encodePublication({
    schemaVersion: 2,
    source,
    destination,
    naming: { ...request([]), module: identity, targetContractVersion: 8 },
    retain: [...sourceBodies.keys()].map((name) => ({
      pathHex: Buffer.from(name).toString("hex"),
      reason: name === finder ? "mount-artifact" : "unchanged-material",
      evidence: ["Synthetic archived maintenance disposition."],
    })),
  });
  const plan = compileNativeArtifactPlan(template, {
    sourceSha256: digest(source),
    destinationSha256: digest(destination),
  });
  if (plan.outcome !== "compiled") assert.fail(JSON.stringify(plan));
  const operations = plan.plan.operations;
  assert.equal(
    operations.find((operation) => operation.kind === "archive-mount-artifact")
      ?.source.pathHex,
    Buffer.from(finder).toString("hex"),
  );
  const approvalBinding = {
    encoding: "academic-os-native-artifact-plan-approval/1",
    scope: "isolated-genesis-acceptance-only",
    requestId: "finder-archive-template",
    releaseDigest: legacy,
    catalog: { hostSha256: legacy, ledgerClaimSha256: legacy },
    packet: { byteLength: template.byteLength, byteSha256: sha256(template) },
    planVersion: 2,
    planSha256: plan.planSha256,
    module: { id: identity.module, code: identity.moduleCode },
    source: {
      candidateId: `native-${legacy}`,
      admissionSha256: source.admissionSha256,
      receiptSha256: source.receiptSha256,
      copiedManifestSha256: legacy,
      observationSha256: digest(source),
    },
    destination: {
      candidateId: `candidate-${legacy}`,
      admissionSha256: legacy,
      observationSha256: legacy,
      projectionSha256: digest(destination),
      expectedHeadSha256: null,
    },
  } satisfies ApprovalBinding;
  const acceptance = encodePublication({
    schemaVersion: 3,
    kind: "native-artifact-plan-accepted",
    approvalBinding,
    approvalBindingSha256: digest(approvalBinding),
  });
  const packetPath = join(f.root, "inputs", "finder-archive-packet.json");
  const acceptancePath = join(f.root, "inputs", "finder-archive-accepted.json");
  await writeFile(packetPath, template, { mode: 0o600 });
  await writeFile(acceptancePath, acceptance, { mode: 0o600 });

  async function leavePending(requestId: string, path: string) {
    const ordinal = operations.findIndex(
      (operation) =>
        operation.kind === "copy-retained-regular" &&
        operation.destinationPath === path,
    );
    const operation = operations[ordinal];
    assert.ok(operation);
    const args = [
      "--request",
      requestId,
      "--candidate",
      candidateId,
      "--source-candidate",
      sourceCandidateId,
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
    const prepared = f.command([host, "prepare-named-placement", ...args]);
    assert.equal(prepared.status, 0, prepared.stdout + prepared.stderr);
    const preview = JSON.parse(prepared.stdout);
    assert.equal(preview.kind, "named-subtree-preflighted");
    assert.equal(preview.binding.members.length, 1);
    assert.deepEqual(
      preview.binding.members[0].destinationPath,
      path.split("/"),
    );
    const approval = encodePublication({
      schemaVersion: 3,
      kind: "native-named-placement-intent",
      binding: preview.binding,
      packet: preview.packet,
      signatureBase64: sign(
        null,
        encodePublication(preview.binding),
        privateKey,
      ).toString("base64"),
    });
    const approvalPath = join(f.root, "inputs", `${requestId}.json`);
    await writeFile(approvalPath, approval, { mode: 0o600 });
    await writeFile(
      f.checkpoint,
      JSON.stringify({ edge: "before-exclusive-promote", action: "kill" }),
      { mode: 0o600 },
    );
    const stopped = f.command([
      host,
      "apply-named-placement",
      ...args,
      "--approval",
      approvalPath,
    ]);
    assert.equal(stopped.signal, "SIGKILL", stopped.stdout + stopped.stderr);
    await unlink(f.checkpoint);
    assert.ok(
      (await f.records()).some(
        (row) =>
          row.kind === "native-named-placement-ready" &&
          row.intentSha256 === sha256(approval),
      ),
    );
  }

  const retry = (id: string) =>
    f.command([cold, "retry-named-placement", "--request", id]);
  const catalog = join(f.anchor, "academic-os-control-publication");
  const target = join(catalog, "candidates", candidateId);
  await leavePending("finder-clean-pending", first);
  await assert.rejects(lstat(join(target, first)), { code: "ENOENT" });
  const positive = retry("finder-clean-pending");
  assert.equal(positive.status, 0, positive.stdout + positive.stderr);
  const completed = JSON.parse(positive.stdout);
  assert.equal(completed.kind, "settled-named-subtree");
  assert.deepEqual(
    await readFile(join(target, first)),
    sourceBodies.get(first),
  );

  await leavePending("finder-changed-pending", pending);
  const pendingLedger = await readFile(f.ledger);
  const before = await readdir(target);
  const ownedFinder = join(
    catalog,
    "native-sources",
    sourceCandidateId,
    "payload",
    finder,
  );
  const original = Buffer.from(await readFile(ownedFinder));
  assert.deepEqual(original, sourceBodies.get(finder));
  const changed = Buffer.alloc(original.byteLength, 0x5a);
  await writeFile(ownedFinder, changed);
  const refused = retry("finder-changed-pending");
  assert.equal(refused.status, 2, refused.stdout + refused.stderr);
  const refusal = JSON.parse(refused.stdout);
  assert.equal(refusal.kind, "refused");
  assert.equal(refusal.code, "evidence-mismatch");
  assert.match(
    refusal.evidence[0],
    /^Pending named placement source qualification failed\./u,
  );
  assert.deepEqual(await readFile(f.ledger), pendingLedger);
  assert.deepEqual(await readdir(target), before);
  await assert.rejects(lstat(join(target, pending)), { code: "ENOENT" });
  assert.deepEqual(await readFile(ownedFinder), changed);

  const alreadySettled = retry("finder-clean-pending");
  assert.equal(
    alreadySettled.status,
    0,
    alreadySettled.stdout + alreadySettled.stderr,
  );
  const retained = JSON.parse(alreadySettled.stdout);
  assert.equal(retained.settlementSha256, completed.settlementSha256);
  assert.equal(retained.replayed, true);
  assert.deepEqual(retained.effects, []);
  assert.deepEqual(await readFile(f.ledger), pendingLedger);
});
