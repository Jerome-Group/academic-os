import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import { readModuleHead } from "../../src/controls/module-head.js";
import {
  encodePublication,
  sha256,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import type { PublicationBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import {
  parseBytes,
  validateCreateResult,
  validateInspectResult,
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import { checkGeneratedContract9Audit } from "./contract9-structural-audit.js";
import { publicationFixture } from "./fixtures.js";
import { fixture } from "./native-policy-fixture.js";

test("publishes and cold-replays an initial Contract 9 generation through the guarded package", {
  skip: process.platform !== "darwin",
  timeout: 180_000,
}, async (context) => {
  const f = await fixture("contract9-generated-genesis");
  context.diagnostic(`Retained generated genesis fixture ${f.root}`);
  const host = join(f.host, "publication.mjs");
  const extracted = join(f.extracted, "publication.mjs");
  function create(request: string) {
    const invocation = f.command([
      host,
      "create-generated-candidate",
      "--request",
      request,
      "--identity",
      f.identityPath,
    ]);
    assert.equal(invocation.status, 0, invocation.stdout + invocation.stderr);
    const result = parseBytes(
      Buffer.from(invocation.stdout),
      validateCreateResult,
    );
    if (result.kind !== "created") assert.fail(invocation.stdout);
    return result.candidate.candidateId;
  }
  const v8 = publicationFixture();
  const v9 = {
    ...v8.bundle,
    $schema: "urn:academic-os:publication-bundle:2",
    schemaVersion: 2,
  } satisfies PublicationBundle;
  const v8Path = join(f.root, "inputs", "contract8.json");
  const v9Path = join(f.root, "inputs", "contract9.json");
  await writeFile(v8Path, v8.bundleBytes, { flag: "wx" });
  await writeFile(v9Path, encodePublication(v9), { flag: "wx" });

  function publish(
    entry: string,
    candidateId: string,
    request: string,
    bundle: string,
    previous?: string,
  ) {
    const invocation = f.command([
      entry,
      "publish-generation",
      "--request",
      request,
      "--candidate",
      candidateId,
      "--bundle",
      bundle,
      ...(previous ? ["--expected-head", previous] : ["--expect-absent"]),
    ]);
    return {
      result: parseBytes(Buffer.from(invocation.stdout), validatePublishResult),
      status: invocation.status,
    };
  }
  function requirePublication(
    attempt: ReturnType<typeof publish>,
    replayed = false,
  ) {
    const { result, status } = attempt;
    assert.equal(status, 0, JSON.stringify(result));
    if (result.kind !== "published") assert.fail(JSON.stringify(result));
    assert.equal(result.replayed, replayed);
    assert.equal(result.currentHead.kind, "selected");
    return result;
  }
  const candidateRoot = (candidate: string) =>
    join(f.anchor, "academic-os-control-publication", "candidates", candidate);
  async function inspect(candidate: string, generation?: string) {
    const result = f.command([
      extracted,
      "inspect-candidate",
      "--candidate",
      candidate,
      ...(generation ? ["--generation", generation] : []),
    ]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const report = parseBytes(
      Buffer.from(result.stdout),
      validateInspectResult,
    );
    if (report.kind !== "inspected") assert.fail(result.stdout);
    const root = candidateRoot(candidate);
    for (const file of report.files) {
      assert.deepEqual(
        await readFile(join(root, file.path)),
        Buffer.from(thawBytes(file.bytes)),
      );
    }
    return report;
  }

  const candidate9 = create("candidate-generated-nine");
  const initial = requirePublication(
    publish(host, candidate9, "initial-generated-nine", v9Path),
  );
  const selected9 = initial.receipt.selectedHead;
  const bytes = thawBytes(selected9.head);
  const head = readModuleHead({ kind: "file", path: moduleHeadPath, bytes });
  if (head.kind !== "read") assert.fail(JSON.stringify(head));
  assert.equal(head.value.$schema, "urn:academic-os:module-head:2");
  assert.equal(head.value.contractVersion, 9);
  assert.equal(
    head.value.generation.schema,
    "urn:academic-os:control-generation:2",
  );
  const current = await inspect(candidate9);
  const pinned = await inspect(candidate9, selected9.generationId);
  assert.deepEqual(current.selection, selected9);
  assert.deepEqual(pinned, current);
  const driveMount = join(f.root, "portable");
  const portable = join(driveMount, "Modules", "Y1S1", v8.identity.moduleCode);
  for (const file of current.files) {
    const destination = join(portable, file.path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(candidateRoot(candidate9), file.path), destination);
    assert.deepEqual(
      await readFile(destination),
      Buffer.from(thawBytes(file.bytes)),
    );
  }
  const ordinary = f.command([
    "dist/src/cli.js",
    "module",
    "inspect",
    "--root",
    portable,
    "--json",
  ]);
  assert.equal(ordinary.status, 0, ordinary.stdout + ordinary.stderr);
  const moduleReport = JSON.parse(ordinary.stdout);
  assert.equal(moduleReport.kind, "canonical");
  assert.equal(moduleReport.coverage, "validated-module-data");
  assert.equal(moduleReport.shape.head.contractVersion, 9);
  assert.equal(moduleReport.controls.length, 18);
  assert.equal(
    moduleReport.contextConformance.scope,
    "selected-terms-and-decisions",
  );
  assert.equal(
    moduleReport.contextConformance.authority.generation,
    selected9.generationId,
  );
  for (const [role, path] of [
    ["terms", moduleReport.contextConformance.authority.termsPath],
    ["decisions", moduleReport.contextConformance.authority.decisionsPath],
  ]) {
    assert.ok(
      moduleReport.controls.some(
        (item: { role: string; path: string }) =>
          item.role === role && item.path === path,
      ),
      role,
    );
  }
  await checkGeneratedContract9Audit({
    f,
    driveMount,
    portable,
    moduleCode: v8.identity.moduleCode,
    selectedFiles: current.files,
    contextConformance: moduleReport.contextConformance,
  });
  assert.equal(
    current.files.filter(({ kind }) => kind === "control").length,
    18,
  );
  const generation = current.files.find(({ kind }) => kind === "generation");
  assert.ok(generation);
  assert.equal(
    sha256(thawBytes(generation.bytes)),
    head.value.generation.byteSha256,
  );
  assert.equal(head.value.generation.file, generation.path);
  const originalLedger = await readFile(f.ledger);
  const retry = requirePublication(
    publish(extracted, candidate9, "initial-generated-nine", v9Path),
    true,
  );
  assert.deepEqual(retry.receipt, initial.receipt);
  assert.deepEqual(retry.currentHead, initial.currentHead);
  assert.deepEqual(await readFile(f.ledger), originalLedger);

  function refused(attempt: ReturnType<typeof publish>, code: string) {
    assert.notEqual(attempt.status, 0);
    if (attempt.result.kind !== "refused") assert.fail(JSON.stringify(attempt));
    assert.equal(attempt.result.code, code);
  }
  refused(publish(host, candidate9, "new-nine-request", v9Path), "stale-head");
  refused(
    publish(
      host,
      candidate9,
      "explicit-nine-predecessor",
      v9Path,
      selected9.head.byteSha256,
    ),
    "unsupported-effect",
  );
  refused(
    publish(
      host,
      candidate9,
      "eight-replaces-nine",
      v8Path,
      selected9.head.byteSha256,
    ),
    "unsupported-effect",
  );
  refused(
    publish(host, candidate9, "initial-generated-nine", v8Path),
    "request-conflict",
  );
  assert.deepEqual(await readFile(f.ledger), originalLedger);
  assert.deepEqual((await inspect(candidate9)).selection, selected9);

  const candidate8 = create("candidate-generated-eight");
  const first8 = requirePublication(
    publish(host, candidate8, "initial-generated-eight", v8Path),
  );
  const selected8 = first8.receipt.selectedHead;
  const oldHead = readModuleHead({
    kind: "file",
    path: moduleHeadPath,
    bytes: thawBytes(selected8.head),
  });
  if (oldHead.kind !== "read") assert.fail(JSON.stringify(oldHead));
  assert.equal(oldHead.value.contractVersion, 8);
  const beforeOccupied8 = await readFile(f.ledger);
  refused(
    publish(extracted, candidate8, "nine-replaces-eight", v9Path),
    "stale-head",
  );
  assert.deepEqual(await readFile(f.ledger), beforeOccupied8);
  const successor8 = requirePublication(
    publish(
      extracted,
      candidate8,
      "successor-generated-eight",
      v8Path,
      selected8.head.byteSha256,
    ),
  );
  const next8 = successor8.receipt.selectedHead;
  const readback = await inspect(candidate8);
  assert.deepEqual(readback.selection, next8);
  assert.notEqual(next8.head.byteSha256, selected8.head.byteSha256);
  const afterSuccessor = await readFile(f.ledger);
  const retry8 = requirePublication(
    publish(host, candidate8, "initial-generated-eight", v8Path),
    true,
  );
  assert.deepEqual(retry8.receipt, first8.receipt);
  assert.deepEqual(retry8.currentHead, successor8.currentHead);
  assert.deepEqual(await readFile(f.ledger), afterSuccessor);
});
