import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type {
  CompileResult,
  InstalledReleaseAnchor,
  RunResult,
  SnapshotPacket,
} from "../../src/controls/generated/module-verification-1.js";
import { validateSupportedModuleData } from "../../src/controls/schema-registry.js";
import {
  encodePublication,
  freezeBytes,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import type { PublicationBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import {
  parseBytes,
  validateCreateResult,
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import {
  binding,
  parseVerification,
  valueBinding,
} from "../../src/module-verification/packets.js";
import { publicationFixture } from "./fixtures.js";
import { fixture } from "./native-policy-fixture.js";

const node24 = process.versions.node.startsWith("24.")
  ? process.execPath
  : process.env.ACADEMIC_OS_VERIFICATION_NODE24;

test("runs the exact settled Contract 9 kit under a distinct acquired evidence owner", {
  skip: process.platform !== "darwin" || node24 === undefined,
  timeout: 180_000,
}, async (context) => {
  assert.ok(node24);
  const f = await fixture("acquired-verification-run");
  context.diagnostic(`Retained synthetic acquired-run fixture ${f.root}`);
  const cli = join(f.host, "src/cli.js");
  const created = f.command([
    cli,
    "controls",
    "create-generated-candidate",
    "--request",
    "held-run-candidate",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(created.status, 0, created.stderr || created.stdout);
  const candidate = parseBytes(
    Buffer.from(created.stdout),
    validateCreateResult,
  );
  assert.equal(candidate.kind, "created");
  const candidateId = candidate.candidate.candidateId;
  const runtime = parseVerification<InstalledReleaseAnchor>(
    JSON.parse(
      await readFile(
        join(f.host, "src/module-verification/release/anchor.json"),
        "utf8",
      ),
    ),
    "InstalledReleaseAnchor",
  );
  const { bundle } = publicationFixture("Synthetic private controls", 2);
  const generationBundle = {
    ...bundle,
    schemaVersion: 2,
    $schema: "urn:academic-os:publication-bundle:2",
    controls: bundle.controls.map((control) => {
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
          encodePublication({ ...value, runtime: runtime.release }),
        ),
      };
    }),
  } satisfies PublicationBundle;
  const bundlePath = join(f.root, "inputs", "held-run-generation.json");
  await writeFile(bundlePath, encodePublication(generationBundle), {
    mode: 0o600,
    flag: "wx",
  });
  const published = f.command([
    cli,
    "controls",
    "publish-generation",
    "--candidate",
    candidateId,
    "--request",
    "held-run-generation",
    "--expect-absent",
    "--bundle",
    bundlePath,
  ]);
  assert.equal(published.status, 0, published.stderr || published.stdout);
  const publication = parseBytes(
    Buffer.from(published.stdout),
    validatePublishResult,
  );
  assert.equal(publication.kind, "published");
  const { receipt } = publication;
  const manifest = receipt.manifest.find(({ kind }) => kind === "generation");
  const preferences = generationBundle.dependencies.find(
    ({ kind }) => kind === "shared-preferences",
  );
  assert.ok(manifest && preferences);
  const snapshot = parseVerification<SnapshotPacket>(
    {
      protocol: "module-verification-observation/1",
      admission: {
        kind: "acquisition-handle/1",
        owner: "controls-publication",
        handle: candidateId,
        receipt: binding(encodePublication(receipt)),
        manifest: binding(thawBytes(manifest.bytes)),
      },
      scope: {
        kind: "supplied-bytes",
        limitations: ["Exact isolated synthetic publication."],
      },
      selectedFiles: receipt.manifest
        .filter(({ kind }) => kind !== "retained-input")
        .map(({ path, bytes }) => ({ path, content: bytes })),
      observations: [],
      acceptedDecisions: [],
      procedurePreferences: [
        { path: preferences.path, content: preferences.bytes },
      ],
    },
    "SnapshotPacket",
  );
  const input = join(f.root, "inputs", "held-verification.json");
  const spawn = (arguments_: string[]) => {
    const result = spawnSync(node24, arguments_, {
      encoding: "utf8",
      timeout: 60_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    assert.ifError(result.error);
    return result;
  };
  await writeFile(input, encodePublication(snapshot), {
    mode: 0o600,
    flag: "wx",
  });
  const compiled = spawn([
    cli,
    "module",
    "verification",
    "compile",
    "--input",
    input,
  ]);
  assert.equal(compiled.status, 0, compiled.stderr || compiled.stdout);
  const compilation = parseVerification<CompileResult>(
    JSON.parse(compiled.stdout),
    "CompileResult",
    false,
  );
  assert.equal(compilation.kind, "compiled");
  const { kit } = compilation;
  const packet = { action: "run", snapshot, kit, reviews: [] };
  const ledger = await readFile(f.ledger);

  const ownerRoot = await mkdtemp(
    join(await realpath(tmpdir()), "acquired-verification-evidence-"),
  );
  try {
    const parent = join(ownerRoot, "acquired");
    const synthetic = join(ownerRoot, "synthetic");
    const anchors = join(f.host, "src/module-verification/run-retention");
    for (const directory of [parent, synthetic, anchors])
      await mkdir(directory, { recursive: true, mode: 0o700 });
    async function anchor(file: string, path: string, scope: string) {
      const observed = await stat(path, { bigint: true });
      await writeFile(
        join(anchors, file),
        encodePublication({
          protocol: "module-verification-run-owner/1",
          scope,
          parent: path,
          exclusionRoots: [],
          device: String(observed.dev),
          inode: String(observed.ino),
        }),
        { mode: 0o600, flag: "wx" },
      );
    }
    await anchor("anchor.json", synthetic, "isolated-synthetic");
    async function run(value: typeof packet, status: number) {
      await writeFile(input, encodePublication(value), { mode: 0o600 });
      const execution = spawn([
        cli,
        "module",
        "verification",
        "run",
        "--input",
        input,
      ]);
      assert.equal(
        execution.status,
        status,
        execution.stderr || execution.stdout.slice(0, 1024),
      );
      return parseVerification<RunResult>(
        JSON.parse(execution.stdout),
        "RunResult",
        false,
      );
    }

    const missing = await run(packet, 2);
    assert.equal(missing.kind, "refused");
    assert.deepEqual(await readdir(synthetic), []);
    assert.deepEqual(await readdir(parent), []);
    await anchor("acquired-anchor.json", f.anchor, "held-acquisition");
    const catalog = (await readdir(f.anchor)).sort();
    const overlap = await run(packet, 2);
    assert.equal(overlap.kind, "refused");
    assert.equal(overlap.refusal.kind, "malformed-packet");
    assert.match(overlap.refusal.diagnostics[0], /excluded root/u);
    assert.deepEqual((await readdir(f.anchor)).sort(), catalog);
    await unlink(join(anchors, "acquired-anchor.json"));
    await anchor("acquired-anchor.json", parent, "held-acquisition");
    const acquiredAnchor = join(anchors, "acquired-anchor.json");
    await chmod(acquiredAnchor, 0o644);
    const nonprivate = await run(packet, 2);
    assert.equal(nonprivate.kind, "refused");
    assert.equal(nonprivate.refusal.kind, "malformed-packet");
    assert.deepEqual(await readdir(parent), []);
    await chmod(acquiredAnchor, 0o600);

    const staleKit = await run(
      {
        ...packet,
        kit: { ...kit, digest: binding(Buffer.from("different kit")) },
      },
      2,
    );
    assert.equal(staleKit.kind, "refused");
    assert.equal(staleKit.refusal.kind, "stale-input");
    assert.deepEqual(await readdir(parent), []);

    const recorded = await run(packet, 0);
    assert.equal(recorded.kind, "recorded");
    assert.deepEqual(recorded.proof.kit, kit.digest);
    assert.deepEqual(recorded.proof.inputManifest, kit.plan.inputManifest);
    assert.deepEqual(recorded.proof.runtimeRelease, runtime.release);
    assert.equal(recorded.proof.results[0]?.kind, "observed");
    const teardown = recorded.proof.evidenceFiles.find(
      ({ path }) => path === "teardown.json",
    );
    assert.ok(teardown);
    const settled = JSON.parse(
      Buffer.from(thawBytes(teardown.content)).toString("utf8"),
    );
    assert.equal(settled.spawnedChildren, 0);
    assert.equal(settled.scratchAllocated, false);
    assert.equal(recorded.proof.cleanup.kind, "retained");
    const [owned] = await readdir(parent);
    assert.ok(owned && owned.startsWith("module-verification-acquired-run-"));
    assert.deepEqual(await readdir(parent), [owned]);
    const runRoot = join(parent, owned);
    const proofBinding = valueBinding(recorded.proof);
    const readback = spawn([
      join(f.host, "src/module-verification/retained-run-command.js"),
      "--run-directory",
      runRoot,
      "--claim",
      recorded.proof.cleanup.claim.byteSha256,
      "--proof",
      proofBinding.byteSha256,
    ]);
    assert.equal(readback.status, 0, readback.stderr || readback.stdout);
    assert.equal(JSON.parse(readback.stdout).kind, "verified-run-evidence");
    assert.deepEqual(JSON.parse(readback.stdout).proof, proofBinding);
    assert.deepEqual(await readdir(synthetic), []);
    assert.deepEqual(await readFile(f.ledger), ledger);

    const direct = spawn([
      "--input-type=module",
      "--eval",
      `
      import { readFileSync } from "node:fs";
      import { executeVerificationRun } from ${JSON.stringify(join(f.host, "src/module-verification/execute-run.js"))};
      console.log(JSON.stringify(await executeVerificationRun(JSON.parse(readFileSync(process.argv[1], "utf8")))));
    `,
      input,
    ]);
    assert.equal(direct.status, 0, direct.stderr || direct.stdout);
    const detached = parseVerification<RunResult>(
      JSON.parse(direct.stdout),
      "RunResult",
      false,
    );
    assert.equal(detached.kind, "refused");
    assert.equal(detached.refusal.kind, "unsupported-admission");
    assert.deepEqual(await readdir(parent), [owned]);
    await writeFile(
      join(f.root, "acquired-run-receipt.json"),
      encodePublication({
        scope: "isolated fixture under its acquired verification owner",
        publication: binding(encodePublication(receipt)),
        kit: kit.digest,
        proof: proofBinding,
        claim: recorded.proof.cleanup.claim,
        input: recorded.proof.inputManifest,
        runtime: runtime.release,
        unchangedPublicationLedger: binding(ledger),
        failures: [
          "missing-acquired-owner",
          "publication-owner-overlap",
          "stale-kit",
          "detached-unsupported",
        ],
      }),
      { mode: 0o600, flag: "wx" },
    );
  } finally {
    await rm(ownerRoot, { recursive: true });
  }
});
