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
import { join } from "node:path";
import { test } from "node:test";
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
import type { Contract9NamedArtifactBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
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

test("prepares, authorizes and recovers one owned named subtree across both promotion barriers", {
  skip: process.platform !== "darwin",
  timeout: 240_000,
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
  const directories = [
    "",
    "issued",
    "issued/originals",
    "notes",
    "notes/retained",
  ];
  for (const name of directories.slice(1))
    await mkdir(join(f.source, name), { mode: 0o700 });
  const filename = "Synthetic_Source_1.pdf";
  const second = "Synthetic_Source_2.pdf";
  const sourceBodies = [
    [`issued/originals/${filename}`, Buffer.alloc(683_249, 5)],
    [`notes/retained/${second}`, Buffer.alloc(57, 6)],
  ] as const;
  const files = [];
  for (const [name, bytes] of sourceBodies) {
    await writeFile(join(f.source, name), bytes, { mode: 0o600 });
    files.push({
      kind: "regular" as const,
      pathHex: Buffer.from(name).toString("hex"),
      byteLength: bytes.byteLength,
      byteSha256: sha256(bytes),
    });
  }
  const [one, two] = files;
  assert.ok(one && two);
  const named = one;
  const other = two;
  const members: SourceMember[] = directories.map((name) => ({
    kind: "directory",
    pathHex: Buffer.from(name).toString("hex"),
  }));
  members.push(one, two);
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

  async function inputs(sharedTop: boolean) {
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
    assert.equal(first.sequence.kind, "source");
    const naming = {
      ...request(
        sharedTop
          ? [
              first,
              artifact({
                id: "artifact:two",
                source: {
                  ...first.source,
                  filename: second,
                  id: `source:${digest(other)}`,
                },
                sequence: { ...first.sequence, token: "2" },
              }),
            ]
          : [first],
      ),
      module: identity,
      targetContractVersion: 8,
    };
    const template = encodePublication({
      schemaVersion: 2,
      source,
      destination,
      naming,
      retain: sharedTop
        ? []
        : [
            {
              pathHex: other.pathHex,
              reason: "unchanged-material",
              evidence: ["retain synthetic notes"],
            },
          ],
    });
    const compiled = compileNativeArtifactPlan(template, {
      sourceSha256: digest(source),
      destinationSha256: digest(destination),
    });
    assert.equal(compiled.outcome, "compiled", JSON.stringify(compiled));
    const operationOrdinal = compiled.plan.operations.findIndex(
      (op) => op.kind === "copy-regular" && op.source.pathHex === named.pathHex,
    );
    const operation = compiled.plan.operations[operationOrdinal];
    assert.ok(operation?.kind === "copy-regular");
    const approvalBinding = {
      encoding: "academic-os-native-artifact-plan-approval/1",
      scope: "isolated-genesis-acceptance-only",
      requestId: "synthetic-template",
      releaseDigest: original,
      catalog: { hostSha256: original, ledgerClaimSha256: original },
      packet: { byteLength: template.byteLength, byteSha256: sha256(template) },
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
    const packetPath = join(f.root, "inputs", `packet-${sharedTop}.json`);
    const acceptancePath = join(
      f.root,
      "inputs",
      `acceptance-${sharedTop}.json`,
    );
    await writeFile(packetPath, template, { mode: 0o600 });
    await writeFile(acceptancePath, acceptance, { mode: 0o600 });
    return {
      packetPath,
      acceptancePath,
      templateSha: sha256(acceptance),
      operationOrdinal,
      operation,
      planSha: compiled.planSha256,
    };
  }
  const solo = await inputs(false);
  const group = await inputs(true);
  const catalog = join(f.anchor, "academic-os-control-publication");
  const root = join(catalog, "candidates", destinationCandidateId);
  const originalEntries = await readdir(root);
  const ledger = await readFile(f.ledger);
  const operands = (chosen: typeof solo, pin = chosen.templateSha) => [
    "--request",
    "one-named-placement",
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

  const { bundle } = publicationFixture("Synthetic private controls", 2);
  const namedEvidence = {
    kind: "evidence",
    id: `evidence:named-placement:${digest(solo.operation)}`,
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
                id: solo.operation.classification.id,
              },
              requiredSources: [namedEvidence],
            },
          ],
        }),
      ),
    };
  });
  const namedBundle = {
    ...bundle,
    $schema: "urn:academic-os:publication-bundle:4",
    schemaVersion: 4,
    controls,
    namedArtifactPlacements: [
      {
        requestId: "one-named-placement",
        settlementSha256: settlement.settlementSha256,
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
  assert.deepEqual(await readFile(f.ledger), finalLedger);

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
  assert.equal(placed.sources[0]?.id, solo.operation.classification.source.id);
  assert.equal(placed.artifacts[0]?.path, solo.operation.destinationPath);
  assert.ok(
    current.files.every(({ path }) => path !== solo.operation.destinationPath),
  );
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
  const placedArtifact = placed.artifacts[0];
  assert.ok(generation && preferences && placedArtifact);
  const observation = logicalFile(
    placedArtifact.path,
    await readFile(finalFile),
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
          reference: namedEvidence,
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
    "compiles the exact current selected owner and named Artifact closure",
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
        { ...packet, observations: [artifactObservation, artifactObservation] },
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

  await writeFile(finalFile, Buffer.alloc(683_249, 9));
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
  for (const [sourcePath, originalBytes] of sourceBodies)
    assert.deepEqual(await readFile(join(f.source, sourcePath)), originalBytes);
});
