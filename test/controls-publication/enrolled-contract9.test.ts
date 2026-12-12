import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { isRecord } from "../../src/conformance/value-shape.js";
import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import {
  digest,
  encodePublication,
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
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import { systemPlistReader } from "../../src/launchd/external-storage-policy.js";
import { compileNativeArtifactPlan } from "../../src/migration/native-artifact-plan/compile.js";
import { artifact, request } from "../naming/fixtures.js";
import { publicationFixture } from "./fixtures.js";
import { fixture, raw } from "./native-policy-fixture.js";

const uuidPattern = /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/iu;
function uuid(value: unknown) {
  assert.equal(typeof value, "string");
  const match = String(value).match(uuidPattern);
  assert.ok(match);
  return match[0].toLowerCase();
}

function mountPoint(path: string) {
  const mount = execFileSync("/bin/df", ["-P", path], {
    encoding: "utf8",
    timeout: 10_000,
  })
    .trimEnd()
    .split("\n")
    .at(-1)
    ?.match(/% +(.+)$/u)?.[1];
  assert.ok(mount);
  return mount;
}

async function fixtureVolume(parent: string) {
  assert.equal(await realpath(parent), parent);
  const mount = mountPoint(parent);
  assert.ok(parent.startsWith(`${mount}/`));
  const volume = systemPlistReader("diskutil", ["info", "-plist", mount]);
  assert.equal(volume.MountPoint, mount);
  assert.equal(volume.Internal, false);
  assert.equal(volume.FilesystemType, "apfs");
  assert.equal(volume.BusProtocol, "Disk Image");
  assert.equal(volume.GlobalPermissionsEnabled, true);
  const { images } = systemPlistReader("hdiutil", ["info", "-plist"]);
  assert.ok(Array.isArray(images));
  const attachments = images.filter(
    (entry) =>
      isRecord(entry) &&
      Array.isArray(entry["system-entities"]) &&
      entry["system-entities"].some(
        (entity) => isRecord(entity) && entity["mount-point"] === mount,
      ),
  );
  assert.equal(attachments.length, 1);
  const image: unknown = attachments[0]["image-path"];
  assert.ok(typeof image === "string");
  assert.equal(await realpath(image), image);
  const backingMount = mountPoint(dirname(image));
  const backing = systemPlistReader("diskutil", [
    "info",
    "-plist",
    backingMount,
  ]);
  assert.equal(backing.MountPoint, backingMount);
  assert.ok(image.startsWith(`${backingMount}/`));
  assert.equal(backing.Internal, false);
  assert.equal(backing.FilesystemType, "apfs");
  assert.notEqual(backing.BusProtocol, "Disk Image");
  assert.notEqual((await lstat(image)).dev, (await lstat(parent)).dev);
  return {
    mount,
    image,
    backingMount,
    volume: uuid(volume.VolumeUUID),
    backingVolume: uuid(backing.VolumeUUID),
    account: uuid(
      execFileSync(
        "/usr/bin/dsmemberutil",
        ["getuuid", "-u", String(process.getuid?.())],
        { encoding: "utf8", timeout: 10_000 },
      ),
    ),
    host: uuid(
      execFileSync(
        "/usr/sbin/ioreg",
        ["-rd1", "-c", "IOPlatformExpertDevice"],
        { encoding: "utf8", timeout: 10_000 },
      ).match(/"IOPlatformUUID" = "([^"]+)"/u)?.[1],
    ),
  };
}

const parent = process.env.ACADEMIC_OS_ENROLLED_PUBLICATION_FIXTURE_PARENT;
test("enrolled Contract 9 cold-replays its receipt and refuses an unrelated catalog suffix", {
  skip:
    process.platform !== "darwin"
      ? "requires Darwin"
      : !parent
        ? "requires verified external launcher and owned APFS disk image"
        : false,
  timeout: 480_000,
}, async (t) => {
  assert.ok(parent);
  const enrollment = await fixtureVolume(parent);
  const f = await fixture("enrolled-contract9", parent);
  t.after(() => rm(f.root, { recursive: true }));
  const command = (entry: string, ...args: string[]) => {
    const result = f.command([entry, ...args]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return Buffer.from(result.stdout);
  };
  const guarded = join(f.host, "publication.mjs");
  const publishName = "publish-enrolled-contract9-generation";
  const inspectName = "inspect-enrolled-contract9-generation";
  async function install(
    role: "bootstrap-plan" | "bootstrap" | "publication",
    recipe: object = {},
  ) {
    const runtime = join(f.root, role);
    const input = join(f.root, "inputs", `${role}.json`);
    await mkdir(runtime, { mode: 0o700 });
    await writeFile(
      input,
      JSON.stringify({
        version: 1,
        ...enrollment,
        catalog: f.anchor,
        runtime,
        ...recipe,
      }),
      { mode: 0o600 },
    );
    command(
      "scripts/build-control-publication-standalone.mjs",
      runtime,
      `--catalog-${role}-enrollment`,
      input,
    );
    return join(runtime, "publication.mjs");
  }

  const namespace = join(f.anchor, "academic-os-control-publication");
  const gate = join(f.anchor, "journal-ownership");
  await mkdir(namespace, { mode: 0o700 });
  const namespaceInitialLinks = (await lstat(namespace)).nlink;
  await mkdir(gate, { mode: 0o700 });
  await writeFile(join(gate, `${sha256(Buffer.from(f.ledger))}.sqlite`), "", {
    mode: 0o600,
  });
  await writeFile(f.ledger, "", { mode: 0o600 });
  const bootstrapPlan = await install("bootstrap-plan");
  const starter = JSON.parse(
    command(bootstrapPlan, "plan-external-catalog-bootstrap").toString(),
  );
  const { starterSha256, metadataSha256, byteLength: starterBytes } = starter;
  const bootstrap = await install("bootstrap", {
    starterSha256,
    metadataSha256,
  });
  command(bootstrap, "bootstrap-external-catalog");
  assert.equal(sha256(await readFile(f.ledger)), starterSha256);

  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const registration = {
    ...f.registrationInput,
    namedPlacementApprovalSpkiHex: publicKey
      .export({ type: "spki", format: "der" })
      .toString("hex"),
  };
  const registered = await f.run("register", registration);
  assert.equal(registered.status, 0, JSON.stringify(registered.value));
  const registrationDigest = registered.value.registrationDigest;
  const proposed = {
    requestId: "enrolled-fixture-policy",
    deploymentRegistrationDigest: registrationDigest,
    expectedPriorGeneration: null,
    slots: [
      {
        sourceKey: "private-one",
        enclosureLocatorBase64: raw(f.enclosure),
        snapshotLocatorBase64: raw(f.source),
      },
    ],
  };
  const policy = await f.run("install-native-source-policy", proposed);
  assert.equal(policy.status, 0, JSON.stringify(policy.value));
  const { identity, bundle } = publicationFixture();
  const item = artifact();
  const body = Buffer.from("Synthetic enrolled artifact.");
  await writeFile(join(f.source, item.source.filename), body, { mode: 0o600 });
  const source = parseBytes(
    command(
      guarded,
      "create-native-source",
      "--source-key",
      "private-one",
      "--request",
      "enrolled-fixture-acquire",
    ),
    validateAcquisitionResult,
  );
  if (source.kind !== "admitted") assert.fail(JSON.stringify(source));
  function create(requestId: string) {
    const result = parseBytes(
      command(
        guarded,
        "create-generated-candidate",
        "--request",
        requestId,
        "--identity",
        f.identityPath,
      ),
      validateCreateResult,
    );
    if (result.kind !== "created") assert.fail(JSON.stringify(result));
    return result.candidate.candidateId;
  }
  const candidateId = create("enrolled-fixture-candidate");
  const specimen = {
    kind: "regular",
    pathHex: Buffer.from(item.source.filename).toString("hex"),
    byteLength: body.length,
    byteSha256: sha256(body),
  };
  const members = [{ kind: "directory", pathHex: "" }, specimen];
  const history = digest("synthetic archived observation");
  const observed = {
    rootId: history,
    admissionSha256: history,
    receiptSha256: history,
    preservationPolicySha256: digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy: "darwin-native-provenance-accounted/1",
    }),
    manifestSha256: digest(members),
    members,
  };
  const destination = {
    rootId: digest("synthetic archived destination"),
    headSha256: null,
    occupiedPaths: [],
  };
  const packet = encodePublication({
    schemaVersion: 2,
    source: observed,
    destination,
    retain: [],
    naming: {
      ...request([
        {
          ...item,
          source: { ...item.source, id: `source:${digest(specimen)}` },
        },
      ]),
      module: identity,
      targetContractVersion: 8,
    },
  });
  const planned = compileNativeArtifactPlan(packet, {
    sourceSha256: digest(observed),
    destinationSha256: digest(destination),
  });
  if (planned.outcome !== "compiled") assert.fail(JSON.stringify(planned));
  const operation = planned.plan.operations[0];
  assert.ok(operation);
  const approvalBinding = {
    encoding: "academic-os-native-artifact-plan-approval/1",
    scope: "isolated-genesis-acceptance-only",
    requestId: "enrolled-fixture-template",
    releaseDigest: history,
    catalog: { hostSha256: history, ledgerClaimSha256: history },
    packet: { byteLength: packet.length, byteSha256: sha256(packet) },
    planVersion: 2,
    planSha256: planned.planSha256,
    module: { id: identity.module, code: identity.moduleCode },
    source: {
      candidateId: `native-${history}`,
      admissionSha256: history,
      receiptSha256: history,
      copiedManifestSha256: history,
      observationSha256: digest(observed),
    },
    destination: {
      candidateId: `candidate-${history}`,
      admissionSha256: history,
      observationSha256: history,
      projectionSha256: digest(destination),
      expectedHeadSha256: null,
    },
  } satisfies ApprovalBinding;
  const accepted = encodePublication({
    schemaVersion: 3,
    kind: "native-artifact-plan-accepted",
    approvalBinding,
    approvalBindingSha256: digest(approvalBinding),
  });
  const packetPath = join(f.root, "inputs", "packet.json");
  const acceptancePath = join(f.root, "inputs", "acceptance.json");
  await writeFile(packetPath, packet, { mode: 0o600 });
  await writeFile(acceptancePath, accepted, { mode: 0o600 });
  const placementRequest = "enrolled-fixture-placement";
  const operands = [
    "--request",
    placementRequest,
    "--candidate",
    candidateId,
    "--source-candidate",
    source.candidateId,
    "--packet",
    packetPath,
    "--template-acceptance",
    acceptancePath,
    "--template-acceptance-sha256",
    sha256(accepted),
    "--operation",
    "0",
    "--operation-sha256",
    digest(operation),
    "--subtree",
  ];
  const prepared = JSON.parse(
    command(guarded, "prepare-named-placement", ...operands).toString(),
  );
  const approvalPath = join(f.root, "inputs", "approval.json");
  await writeFile(
    approvalPath,
    encodePublication({
      schemaVersion: 3,
      kind: "native-named-placement-intent",
      packet: prepared.packet,
      binding: prepared.binding,
      signatureBase64: sign(
        null,
        encodePublication(prepared.binding),
        privateKey,
      ).toString("base64"),
    }),
    { mode: 0o600 },
  );
  const settlement = JSON.parse(
    command(
      guarded,
      "apply-named-placement",
      ...operands,
      "--approval",
      approvalPath,
    ).toString(),
  );
  assert.equal(settlement.kind, "settled-named-subtree");
  const namedArtifactPlacements: Contract9NamedArtifactBundle["namedArtifactPlacements"] =
    [
      {
        requestId: placementRequest,
        settlementSha256: settlement.settlementSha256,
      },
    ];
  const v4: Contract9NamedArtifactBundle = {
    ...bundle,
    $schema: "urn:academic-os:publication-bundle:4",
    schemaVersion: 4,
    namedArtifactPlacements,
  };
  const bundleBytes = encodePublication(v4);
  const bundlePath = join(f.root, "inputs", "contract9.json");
  await writeFile(bundlePath, bundleBytes, { mode: 0o600 });
  const prefix = await readFile(f.ledger);
  const rows = await f.records();
  const candidate = rows.find(
    (row) =>
      row.kind === "generated-candidate-admitted" &&
      row.candidateId === candidateId,
  );
  assert.ok(candidate?.kind === "generated-candidate-admitted");
  const selectedPolicy = rows.find(
    (row) => row.kind === "native-source-policy-selector-settled",
  );
  assert.ok(selectedPolicy?.kind === "native-source-policy-selector-settled");
  const enrolled = await install("publication", {
    starterSha256,
    starterBytes,
    metadataSha256,
    registrationDigest,
    namespaceInitialLinks,
    policyGenerationSha256: selectedPolicy.generation.sha256,
    nativeLedgerSha256: sha256(prefix),
    nativeLedgerBytes: prefix.length,
    nativeLedgerEvents: rows.length,
    recipe: { registration, proposed },
    publication: {
      candidateId,
      requestId: "enrolled-fixture-publish",
      bundlePath,
      bundleByteLength: bundleBytes.length,
      bundleSha256: sha256(bundleBytes),
      namedArtifactPlacements,
      destinationAdmissionSha256: digest(candidate),
      destinationRootClaimSha256: digest(candidate.root),
    },
  });
  const published = parseBytes(
    command(enrolled, publishName),
    validatePublishResult,
  );
  if (published.kind !== "published") assert.fail(JSON.stringify(published));
  assert.equal(published.replayed, false);

  const readback = parseBytes(
    command(enrolled, inspectName),
    validateInspectResult,
  );
  if (readback.kind !== "inspected") assert.fail(JSON.stringify(readback));
  assert.equal(
    readback.files.filter(({ kind }) => kind === "control").length,
    18,
  );
  assert.deepEqual(readback.selection, published.receipt.selectedHead);
  const target = join(namespace, "candidates", candidateId);
  const head = Buffer.from(thawBytes(published.receipt.selectedHead.head));
  assert.deepEqual(await readFile(join(target, moduleHeadPath)), head);
  assert.equal(JSON.parse(head.toString()).contractVersion, 9);
  const publishedLedger = await readFile(f.ledger);
  assert.deepEqual(publishedLedger.subarray(0, prefix.length), prefix);

  const replay = parseBytes(
    command(enrolled, publishName),
    validatePublishResult,
  );
  if (replay.kind !== "published") assert.fail(JSON.stringify(replay));
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.receipt, published.receipt);
  assert.deepEqual(replay.currentHead, published.currentHead);
  assert.deepEqual(await readFile(f.ledger), publishedLedger);
  t.diagnostic(
    "Installed generation read back 18 controls and cold replay preserved its exact receipt, head, and ledger.",
  );

  const unrelated = create("enrolled-fixture-unrelated-candidate");
  assert.notEqual(unrelated, candidateId);
  const withSuffix = await readFile(f.ledger);
  assert.ok(withSuffix.length > publishedLedger.length);
  assert.deepEqual(
    withSuffix.subarray(0, publishedLedger.length),
    publishedLedger,
  );
  for (const action of [inspectName, publishName]) {
    const refused = f.command([enrolled, action]);
    assert.equal(refused.status, 2, refused.stdout + refused.stderr);
    assert.match(
      refused.stdout,
      /unrelated effect follows the fixed placement prefix/u,
    );
    assert.equal(JSON.parse(refused.stdout).code, "unsafe-namespace");
    assert.deepEqual(await readFile(f.ledger), withSuffix);
    assert.deepEqual(await readFile(join(target, moduleHeadPath)), head);
  }
  t.diagnostic(
    "Installed inspect and publish refused the valid unrelated suffix and preserved the changed ledger and selected head.",
  );
});
