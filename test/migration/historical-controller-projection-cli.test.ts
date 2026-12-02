import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  digest,
  encodeCanonicalJson,
} from "../../src/controls/canonical-json.js";
import { runCli } from "../support/run-cli.js";
import {
  syntheticHistoricalControllers,
  syntheticSourceReceipt,
} from "./historical-archive-fixture.js";

const hash = (data: Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

test("refuses unbound historical packets without touching the fixture", {
  skip: process.platform !== "darwin",
}, async (t) => {
  const directory = await mkdtemp(
    join(tmpdir(), "academic-os-archive-packet-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const packetPath = join(directory, "packet.json");
  const linkedPath = join(directory, "linked.json");
  const bytes = Buffer.from('{"schemaVersion":1}');
  await writeFile(packetPath, bytes);
  await symlink(packetPath, linkedPath);
  const release = hash(
    await readFile(
      new URL("../../src/controls-publication/release.json", import.meta.url),
    ),
  );
  const stale = "0".repeat(64);
  const cases = [
    {
      path: packetPath,
      digest: stale,
      release,
      code: "archive-packet-mismatch",
    },
    {
      path: linkedPath,
      digest: hash(bytes),
      release,
      code: "archive-packet-mismatch",
    },
    {
      path: packetPath,
      digest: hash(bytes),
      release: stale,
      code: "projection-release-mismatch",
    },
    { path: packetPath, digest: hash(bytes), release, code: "invalid-input" },
  ];
  for (const entry of cases) {
    const result = await runCli(
      "migration",
      "project-historical-controllers",
      "--input",
      entry.path,
      "--input-sha256",
      entry.digest,
      "--release-sha256",
      entry.release,
      "--acceptance-sha256",
      stale,
      "--json",
    );
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      authority: "unadmitted",
      effects: [],
      code: entry.code,
    });
  }
  assert.deepEqual(await readFile(packetPath), bytes);
  assert.deepEqual((await readdir(directory)).sort(), [
    "linked.json",
    "packet.json",
  ]);
});

test("projects complete detached archive inputs through the guarded migration CLI", {
  skip: process.platform !== "darwin",
}, async (t) => {
  const directory = await mkdtemp(
    join(tmpdir(), "academic-os-archive-projection-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const packetPath = join(directory, "packet.json");
  const release = hash(
    await readFile(
      new URL("../../src/controls-publication/release.json", import.meta.url),
    ),
  );
  const archive = syntheticHistoricalControllers();
  const acceptanceSha256 = digest(archive.acceptance);
  const json64 = (value: unknown) =>
    Buffer.from(encodeCanonicalJson(value)).toString("base64");
  async function run(packet: unknown, expectedAcceptance: string) {
    const bytes = Buffer.from(encodeCanonicalJson(packet));
    await writeFile(packetPath, bytes);
    const result = await runCli(
      "migration",
      "project-historical-controllers",
      "--input",
      packetPath,
      "--input-sha256",
      hash(bytes),
      "--release-sha256",
      release,
      "--acceptance-sha256",
      expectedAcceptance,
      "--json",
    );
    assert.deepEqual(await readFile(packetPath), bytes);
    assert.deepEqual(await readdir(directory), ["packet.json"]);
    return result;
  }
  async function refuse(
    packet: unknown,
    expectedAcceptance: string,
    code: string,
  ) {
    const result = await run(packet, expectedAcceptance);
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      authority: "unadmitted",
      effects: [],
      code,
    });
  }

  const first = await run(archive.packet, acceptanceSha256);
  assert.equal(first.exitCode, 0, first.stdout);
  assert.equal(
    (await run(archive.packet, acceptanceSha256)).stdout,
    first.stdout,
  );
  const report = JSON.parse(first.stdout);
  assert.equal(report.outcome, "projected");
  assert.equal(report.authority, "unadmitted");
  assert.deepEqual(report.effects, []);
  assert.equal(report.projectionReleaseSha256, release);
  assert.equal(report.archive.acceptanceSha256, acceptanceSha256);
  assert.equal(report.archive.originalProvenance, "unknown");
  assert.equal(
    report.archive.copiedManifestSha256,
    archive.acceptance.approvalBinding.source.copiedManifestSha256,
  );
  assert.deepEqual(
    report.controls.map((control: { role: string }) => control.role),
    ["definition", "profile", "curation", "evidence"],
  );
  assert.equal(report.controls[0].offering.timezone.kind, "unknown");
  assert.equal(report.controls[1].assessments[0].weight.kind, "unknown");
  assert.deepEqual(report.controls[2].events, []);
  assert.equal(report.controls[2].segments.length, 1);
  assert.deepEqual(
    report.controls[3].entries.map(
      (entry: { locator: { byteSha256: string } }) => entry.locator.byteSha256,
    ),
    Object.values(archive.controllers).map((value) => hash(Buffer.from(value))),
  );

  async function refuseBinding(
    binding: unknown,
    code = "archive-acceptance-mismatch",
  ) {
    const acceptance = {
      ...archive.acceptance,
      approvalBinding: binding,
      approvalBindingSha256: digest(binding),
    };
    await refuse(
      { ...archive.packet, acceptanceRecordBase64: json64(acceptance) },
      digest(acceptance),
      code,
    );
  }
  const approved = archive.acceptance.approvalBinding;
  for (const key of ["requestId", "releaseDigest", "catalog", "destination"]) {
    await refuseBinding(
      Object.fromEntries(
        Object.entries(approved).filter(([field]) => field !== key),
      ),
    );
  }
  await refuseBinding({
    ...approved,
    catalog: { hostSha256: approved.catalog.hostSha256 },
  });
  await refuseBinding({
    ...approved,
    destination: { ...approved.destination, candidateId: "unrelated" },
  });
  await refuseBinding({
    ...approved,
    source: { ...approved.source, extraField: true },
  });
  await refuseBinding({
    ...approved,
    source: {
      ...approved.source,
      admissionSha256: hash(Buffer.from("unrelated admission")),
    },
  });
  await refuseBinding(
    {
      ...approved,
      source: {
        ...approved.source,
        copiedManifestSha256: hash(Buffer.from("borrowed manifest")),
      },
    },
    "archive-manifest-mismatch",
  );

  const { sourceAfter: _, ...incompleteReceipt } = syntheticSourceReceipt();
  const invalidReceipt = syntheticHistoricalControllers({
    receipt: incompleteReceipt,
  });
  await refuse(
    invalidReceipt.packet,
    digest(invalidReceipt.acceptance),
    "invalid-archive-receipt",
  );
  await refuse(
    {
      ...archive.packet,
      identityBase64: json64({ ...archive.identity, module: "module:other" }),
    },
    acceptanceSha256,
    "archive-identity-mismatch",
  );
  await refuse(
    {
      ...archive.packet,
      controllers: {
        ...archive.packet.controllers,
        profile: Buffer.from("Stale profile").toString("base64"),
      },
    },
    acceptanceSha256,
    "controller-custody-mismatch",
  );
});

test("refuses equivalent archived authorities and expanded Profile output", {
  skip: process.platform !== "darwin",
}, async (t) => {
  const directory = await mkdtemp(
    join(tmpdir(), "academic-os-archive-conflicts-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const packetPath = join(directory, "packet.json");
  const release = hash(
    await readFile(
      new URL("../../src/controls-publication/release.json", import.meta.url),
    ),
  );
  const cases = [
    {
      fixture: syntheticHistoricalControllers({
        extra: [
          {
            path: "00 Module Admin/10 module definition.yaml",
            text: "additional archived Definition spelling",
            reason: "reserved-control",
          },
        ],
      }),
      code: "competing-definition-authority",
    },
    {
      fixture: syntheticHistoricalControllers({
        extra: [
          {
            path: "00 Module Admin/01 module records.json",
            text: "{}",
            reason: "reserved-control",
          },
        ],
      }),
      code: "competing-definition-authority",
    },
    {
      fixture: syntheticHistoricalControllers({
        extra: [
          {
            path: "00 Module Admin/１０ Module Definition.json",
            text: "{}",
            reason: "unchanged-material",
          },
        ],
      }),
      code: "competing-definition-authority",
    },
    {
      fixture: syntheticHistoricalControllers({ assessmentRows: 20_000 }),
      code: "projection-output-too-large",
    },
    {
      fixture: syntheticHistoricalControllers({
        extraDirectories: ["00 Module Admin/１０ Module Definition.json"],
      }),
      code: "competing-definition-authority",
    },
  ];
  for (const { fixture, code } of cases) {
    const bytes = Buffer.from(encodeCanonicalJson(fixture.packet));
    await writeFile(packetPath, bytes);
    const result = await runCli(
      "migration",
      "project-historical-controllers",
      "--input",
      packetPath,
      "--input-sha256",
      hash(bytes),
      "--release-sha256",
      release,
      "--acceptance-sha256",
      digest(fixture.acceptance),
      "--json",
    );
    assert.equal(result.exitCode, 2, result.stdout);
    assert.equal(JSON.parse(result.stdout).code, code);
    assert.ok(Buffer.byteLength(result.stdout) < 512);
    assert.deepEqual(await readFile(packetPath), bytes);
  }
  assert.deepEqual(await readdir(directory), ["packet.json"]);
});
