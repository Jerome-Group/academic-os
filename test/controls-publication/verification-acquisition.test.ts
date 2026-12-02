import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import type {
  CompileResult,
  InstalledReleaseAnchor,
  SnapshotPacket,
} from "../../src/controls/generated/module-verification-1.js";
import { digest } from "../../src/controls-publication/codec.js";
import { validateAcquisitionResult } from "../../src/controls-publication/schema.js";
import {
  binding,
  bytes,
  logicalFile,
  parseVerification,
} from "../../src/module-verification/packets.js";
import {
  evidenceRef,
  contract9Fixture,
} from "../controls/module-data-fixtures.js";
import {
  sourceBinding,
  syntheticQuestion,
  verificationControls,
  verificationFixture,
} from "../controls/module-verification-fixtures.js";
import { fixture } from "./native-policy-fixture.js";

const node24 = process.versions.node.startsWith("24.")
  ? process.execPath
  : process.env.ACADEMIC_OS_VERIFICATION_NODE24;

test("the host verification compiler checks an exact held native acquisition read-only", {
  skip: process.platform !== "darwin" || node24 === undefined,
  timeout: 360000,
}, async (context) => {
  assert.ok(node24);
  const compilerNode = node24;
  const f = await fixture("verification-acquisition");
  context.diagnostic(`Retained native verification fixture ${f.root}`);
  const anchor = parseVerification<InstalledReleaseAnchor>(
    JSON.parse(
      await readFile(
        join(f.host, "src/module-verification/release/anchor.json"),
        "utf8",
      ),
    ),
    "InstalledReleaseAnchor",
  );
  const preferences = logicalFile(
    "docs/preferences.md",
    "Synthetic shared vocabulary.\n",
  );
  const controls = verificationControls().map((control) => {
    if (control.role === "preferences")
      return {
        ...control,
        sharedBundle: {
          ...control.sharedBundle,
          byteSha256: preferences.content.byteSha256,
        },
      };
    if (control.role === "verification" && control.schemaVersion === 2)
      return { ...control, runtime: anchor.release };
    return control;
  });
  const selected = contract9Fixture(
    verificationFixture(controls).filter(
      ({ path }) => !path.endsWith("/legacy/source.md"),
    ),
  );
  const selectedFiles = selected.map(({ path, bytes }) =>
    logicalFile(path, bytes),
  );
  assert.equal(selectedFiles.length, 20);
  const evidence = logicalFile(
    ".academic-os/legacy/source.md",
    syntheticQuestion,
  );
  for (const file of [...selectedFiles, preferences, evidence]) {
    const target = join(f.source, file.path);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, bytes(file.content), { mode: 0o600, flag: "wx" });
  }
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const cli = join(f.host, "src/cli.js");
  const created = f.command([
    cli,
    "controls",
    "create-native-source",
    "--request",
    "verification-input",
    "--source-key",
    "private-one",
  ]);
  assert.equal(created.status, 0, created.stderr || created.stdout);
  const result: unknown = JSON.parse(created.stdout);
  assert.ok(validateAcquisitionResult(result));
  assert.equal(result.kind, "admitted");
  const records = await f.records();
  const receipt = records.find(
    (row) =>
      row.kind === "native-receipt-intent" &&
      row.scope.candidateId === result.candidateId,
  );
  assert.ok(receipt?.kind === "native-receipt-intent");
  assert.equal(digest(receipt.body), result.receipt.sha256);
  const manifest = receipt.body.destination.planned;
  const packet = parseVerification<SnapshotPacket>(
    {
      protocol: "module-verification-observation/1",
      admission: {
        kind: "acquisition-handle/1",
        owner: "module-acquisition",
        handle: result.candidateId,
        receipt: {
          byteLength: Number(result.receipt.byteLength),
          byteSha256: result.receipt.sha256,
        },
        manifest: {
          byteLength: Number(manifest.byteLength),
          byteSha256: manifest.sha256,
        },
      },
      scope: {
        kind: "supplied-bytes",
        limitations: ["Exact owned synthetic fixture bytes."],
      },
      selectedFiles,
      observations: [
        {
          reference: evidenceRef,
          role: "question",
          file: evidence,
          origin: { kind: "direct", binding: sourceBinding },
        },
      ],
      acceptedDecisions: [],
      procedurePreferences: [preferences],
    },
    "SnapshotPacket",
  );
  assert.ok(packet.admission.kind === "acquisition-handle/1");
  const before = await readFile(f.ledger);
  const input = join(f.root, "inputs", "verification.json");
  async function compile(snapshot: SnapshotPacket, expected: number) {
    await writeFile(input, JSON.stringify(snapshot), { mode: 0o600 });
    const checked = spawnSync(
      compilerNode,
      [cli, "module", "verification", "compile", "--input", input],
      { encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
    );
    assert.equal(
      checked.status,
      expected,
      checked.stderr || checked.stdout.slice(0, 1024),
    );
    return parseVerification<CompileResult>(
      JSON.parse(checked.stdout),
      "CompileResult",
      false,
    );
  }
  const compiled = await compile(packet, 0);
  assert.equal(compiled.kind, "compiled");
  assert.equal(
    compiled.kit.plan.selectedHead.byteSha256,
    selectedFiles.find(({ path }) => path === moduleHeadPath)?.content
      .byteSha256,
  );
  const guidance = compiled.kit.files.find(
    ({ path }) => path === ".agents/skills/verify/SKILL.md",
  );
  assert.ok(guidance);
  const instructions = Buffer.from(bytes(guidance.content)).toString("utf8");
  assert.match(instructions, /structural acquisition kit/u);
  assert.match(
    instructions,
    /fixed selected publication, use its separately enrolled standalone\s+installation with Node 24/u,
  );
  assert.match(
    instructions,
    /node publication\.mjs run-enrolled-verification --input <run-packet>/u,
  );
  assert.match(
    instructions,
    /distinct owned private\s+evidence directory\. Supply the exact current acquired snapshot and complete\s+matching kit/u,
  );
  assert.match(
    instructions,
    /held native acquisition, use the host installation:\s+`academic-os module verification run --input <run-packet>`/u,
  );
  const reordered = await compile(
    {
      ...packet,
      selectedFiles: parseVerification<SnapshotPacket>(
        { ...packet, selectedFiles: packet.selectedFiles.toReversed() },
        "SnapshotPacket",
      ).selectedFiles,
    },
    0,
  );
  assert.deepEqual(reordered, compiled);
  const staleReceipt = await compile(
    {
      ...packet,
      admission: {
        ...packet.admission,
        receipt: binding(Buffer.from("unrelated receipt")),
      },
    },
    2,
  );
  assert.equal(staleReceipt.kind, "refused");
  assert.equal(staleReceipt.refusal.kind, "stale-input");
  assert.equal(staleReceipt.refusal.subject, "acquisition-receipt");
  const stale = await compile(
    {
      ...packet,
      admission: {
        ...packet.admission,
        manifest: binding(Buffer.from("unrelated manifest")),
      },
    },
    2,
  );
  assert.equal(stale.kind, "refused");
  assert.equal(stale.refusal.kind, "stale-input");
  assert.equal(stale.refusal.subject, "acquisition-manifest");
  const altered = await compile(
    {
      ...packet,
      procedurePreferences: [
        logicalFile(preferences.path, "Different supplied preferences.\n"),
      ],
    },
    2,
  );
  assert.equal(altered.kind, "refused");
  assert.equal(altered.refusal.kind, "stale-input");
  assert.equal(altered.refusal.subject, preferences.path);
  const unsupported = await compile(
    {
      ...packet,
      scope: {
        kind: "local-read-only",
        collectorRelease: binding(Buffer.alloc(0)),
        before: binding(Buffer.alloc(0)),
        after: binding(Buffer.alloc(0)),
        physicalReadReceipt: logicalFile("unissued-collector.json", "{}"),
      },
    },
    2,
  );
  assert.equal(unsupported.kind, "refused");
  assert.equal(unsupported.refusal.kind, "unsupported-admission");
  assert.deepEqual(await readFile(f.ledger), before);
  await writeFile(
    join(f.root, "verification-compile-receipt.json"),
    JSON.stringify(
      {
        scope: "isolated synthetic native owner",
        admission: packet.admission,
        selectedHead: compiled.kit.plan.selectedHead,
        selectedGeneration: compiled.kit.plan.selectedGeneration,
        inputManifest: compiled.kit.plan.inputManifest,
        installedRelease: anchor.release,
        exactLedgerBinding: binding(before),
        qualification: [
          "approved-exact-held",
          "refused-stale-receipt",
          "refused-stale-manifest",
          "refused-changed-member",
          "refused-unissued-collector",
        ],
        deterministicRepeat: true,
        ledgerUnchanged: true,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600, flag: "wx" },
  );
});
