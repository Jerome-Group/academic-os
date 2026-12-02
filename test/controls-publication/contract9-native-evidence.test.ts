import assert from "node:assert/strict";
import { chmod, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import { readModuleHead } from "../../src/controls/module-head.js";
import {
  encodePublication,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import type { Contract9NativeEvidenceBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import {
  parseBytes,
  validateAcquisitionResult,
  validateCreateResult,
  validateInspectResult,
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import { publicationFixture } from "./fixtures.js";
import { fixture, raw } from "./native-policy-fixture.js";

test(
  "publishes one retained Contract 9 Evidence file from its own admitted native source",
  {
    skip: process.platform !== "darwin",
    timeout: 240_000,
  },
  async (context) => {
    const f = await fixture("contract9-native-evidence");
    context.diagnostic(`Retained native Evidence fixture ${f.root}`);
    const host = join(f.host, "publication.mjs");
    const extracted = join(f.extracted, "publication.mjs");
    const { bundle } = publicationFixture();
    const dependency = bundle.dependencies.find(
      ({ kind }) => kind === "retained-original",
    );
    assert.ok(dependency?.kind === "retained-original");
    const sourceBody = Buffer.from(thawBytes(dependency.bytes));
    const leaf = "member.bin";
    const nonprivateLeaf = "other.bin";
    const sourceFile = join(f.source, "retained", leaf);
    await mkdir(join(f.source, "retained"), { mode: 0o700 });
    await writeFile(sourceFile, sourceBody, { mode: 0o600 });
    await writeFile(join(f.source, "retained", nonprivateLeaf), sourceBody, {
      mode: 0o600,
    });
    await chmod(join(f.source, "retained", nonprivateLeaf), 0o640);
    const installed = await f.run(
      "install-native-source-policy",
      await f.request(),
    );
    assert.equal(installed.status, 0, JSON.stringify(installed.value));
    const copy = f.command([
      host,
      "create-native-source",
      "--source-key",
      "private-one",
      "--request",
      "retained-native-copy",
    ]);
    assert.equal(copy.status, 0, copy.stdout + copy.stderr);
    const admitted = parseBytes(
      Buffer.from(copy.stdout),
      validateAcquisitionResult,
    );
    if (admitted.kind !== "admitted") assert.fail(copy.stdout);

    function create(request: string) {
      const command = f.command([
        host,
        "create-generated-candidate",
        "--request",
        request,
        "--identity",
        f.identityPath,
      ]);
      assert.equal(command.status, 0, command.stdout + command.stderr);
      const result = parseBytes(
        Buffer.from(command.stdout),
        validateCreateResult,
      );
      if (result.kind !== "created") assert.fail(command.stdout);
      return result.candidate.candidateId;
    }
    const candidate = create("retained-generated-candidate");
    const fresh = create("fresh-generated-candidate");
    const pending = create("pending-generated-candidate");
    const reference: Contract9NativeEvidenceBundle["nativeRetainedEvidence"] = {
      sourceCandidateId: admitted.candidateId,
      sourceReceiptSha256: admitted.receipt.sha256,
      ordinal: 2,
      rawPathComponents: [raw("retained"), raw(leaf)],
      evidenceId: dependency.evidenceId,
      bytes: {
        byteLength: dependency.bytes.byteLength,
        byteSha256: dependency.bytes.byteSha256,
      },
    };
    const canonical = {
      ...bundle,
      $schema: "urn:academic-os:publication-bundle:3",
      schemaVersion: 3,
      dependencies: bundle.dependencies.filter(
        ({ kind }) => kind !== "retained-original",
      ),
      nativeRetainedEvidence: reference,
    } satisfies Contract9NativeEvidenceBundle;
    async function publishCommand(input: {
      entry?: string;
      target?: string;
      request: string;
      proposal: Contract9NativeEvidenceBundle;
    }) {
      const path = join(f.root, "inputs", `${input.request}.json`);
      await writeFile(path, encodePublication(input.proposal), { mode: 0o600 });
      return f.command([
        input.entry ?? host,
        "publish-generation",
        "--candidate",
        input.target ?? candidate,
        "--request",
        input.request,
        "--bundle",
        path,
        "--expect-absent",
      ]);
    }
    async function publish(input: Parameters<typeof publishCommand>[0]) {
      const command = await publishCommand(input);
      return {
        status: command.status,
        result: parseBytes(Buffer.from(command.stdout), validatePublishResult),
      };
    }
    const before = await readFile(f.ledger);
    for (const [request, proposal, code] of [
      [
        "unknown-native-candidate",
        {
          ...canonical,
          nativeRetainedEvidence: {
            ...reference,
            sourceCandidateId: `native-${"1".repeat(64)}`,
          },
        },
        "unknown-candidate",
      ],
      [
        "borrowed-receipt",
        {
          ...canonical,
          nativeRetainedEvidence: {
            ...reference,
            sourceReceiptSha256: "1".repeat(64),
          },
        },
        "evidence-mismatch",
      ],
      [
        "wrong-ordinal",
        { ...canonical, nativeRetainedEvidence: { ...reference, ordinal: 1 } },
        "evidence-mismatch",
      ],
      [
        "wrong-raw-path",
        {
          ...canonical,
          nativeRetainedEvidence: {
            ...reference,
            rawPathComponents: [raw(leaf)],
          },
        },
        "evidence-mismatch",
      ],
      [
        "unsupported-native-file-profile",
        {
          ...canonical,
          nativeRetainedEvidence: {
            ...reference,
            ordinal: 3,
            rawPathComponents: [raw("retained"), raw(nonprivateLeaf)],
          },
        },
        "unsupported-effect",
      ],
      [
        "supplied-native-dependency",
        { ...canonical, dependencies: bundle.dependencies },
        "invalid-controls",
      ],
    ] satisfies [string, Contract9NativeEvidenceBundle, string][]) {
      const refusal = await publish({ request, proposal });
      assert.equal(refusal.status, 2);
      if (refusal.result.kind !== "refused")
        assert.fail(JSON.stringify(refusal));
      assert.equal(refusal.result.code, code);
      assert.deepEqual(await readFile(f.ledger), before);
    }

    const publication = await publish({
      request: "native-evidence-genesis",
      proposal: canonical,
    });
    assert.equal(publication.status, 0, JSON.stringify(publication.result));
    if (publication.result.kind !== "published")
      assert.fail(JSON.stringify(publication.result));
    const selected = publication.result.receipt.selectedHead;
    const head = readModuleHead({
      kind: "file",
      path: moduleHeadPath,
      bytes: thawBytes(selected.head),
    });
    if (head.kind !== "read") assert.fail(JSON.stringify(head));
    assert.equal(head.value.contractVersion, 9);
    assert.equal(publication.result.replayed, false);
    const catalog = join(f.anchor, "academic-os-control-publication");
    const retained = join(catalog, "candidates", candidate, dependency.path);
    assert.deepEqual(await readFile(retained), sourceBody);
    const plan = (await f.records()).find(
      (row) =>
        row.kind === "publication-plan" &&
        row.binding.requestId === "native-evidence-genesis",
    );
    assert.ok(plan?.kind === "publication-plan");
    assert.deepEqual(
      thawBytes(plan.binding.inputBytes),
      encodePublication(canonical),
    );
    const pendingRequest = {
      target: pending,
      request: "pending-evidence-genesis",
      proposal: canonical,
    };
    await writeFile(
      f.checkpoint,
      JSON.stringify({
        edge: "before-head-rename",
        kind: "publication-intent",
        action: "kill",
      }),
    );
    const interrupted = await publishCommand(pendingRequest);
    assert.equal(
      interrupted.signal,
      "SIGKILL",
      interrupted.stdout + interrupted.stderr,
    );
    await unlink(f.checkpoint);
    const pendingLedger = await readFile(f.ledger);
    const heldIntent = (await f.records()).find(
      (row) =>
        row.kind === "publication-intent" &&
        row.requestId === pendingRequest.request,
    );
    assert.ok(heldIntent?.kind === "publication-intent");
    const pendingHead = join(catalog, "candidates", pending, moduleHeadPath);
    const freshHead = join(catalog, "candidates", fresh, moduleHeadPath);
    await assert.rejects(readFile(pendingHead), { code: "ENOENT" });
    const incomplete = await publish({
      target: fresh,
      request: "incomplete-native-evidence",
      proposal: {
        ...canonical,
        controls: canonical.controls.filter(({ role }) => role !== "resources"),
      },
    });
    assert.equal(incomplete.status, 2);
    if (incomplete.result.kind !== "refused")
      assert.fail(JSON.stringify(incomplete));
    assert.equal(incomplete.result.code, "invalid-controls");
    assert.deepEqual(await readFile(f.ledger), pendingLedger);
    await assert.rejects(readFile(pendingHead), { code: "ENOENT" });
    await assert.rejects(readFile(freshHead), { code: "ENOENT" });

    const rebound = await publish({
      ...pendingRequest,
      proposal: {
        ...canonical,
        nativeRetainedEvidence: { ...reference, ordinal: 3 },
      },
    });
    assert.equal(rebound.status, 2);
    if (rebound.result.kind !== "refused") assert.fail(JSON.stringify(rebound));
    assert.equal(rebound.result.code, "request-conflict");
    assert.deepEqual(await readFile(f.ledger), pendingLedger);
    await assert.rejects(readFile(pendingHead), { code: "ENOENT" });

    const admittedFile = join(
      catalog,
      "native-sources",
      admitted.candidateId,
      "payload",
      "retained",
      leaf,
    );
    assert.deepEqual(await readFile(admittedFile), sourceBody);
    await writeFile(admittedFile, Buffer.alloc(sourceBody.length), {
      flag: "r+",
    });
    const stale = await publish({
      target: fresh,
      request: "stale-native-member",
      proposal: canonical,
    });
    assert.equal(stale.status, 2);
    if (stale.result.kind !== "refused") assert.fail(JSON.stringify(stale));
    assert.equal(stale.result.code, "evidence-mismatch");
    assert.match(
      stale.result.evidence.join(" "),
      /^Owned native Evidence source changed\./u,
    );
    assert.deepEqual(await readFile(f.ledger), pendingLedger);
    assert.deepEqual(await readFile(sourceFile), sourceBody);
    await assert.rejects(readFile(pendingHead), { code: "ENOENT" });
    const settledRetry = await publish({ ...pendingRequest, entry: extracted });
    assert.equal(settledRetry.status, 0, JSON.stringify(settledRetry));
    if (settledRetry.result.kind !== "published")
      assert.fail(JSON.stringify(settledRetry));
    assert.equal(settledRetry.result.replayed, true);
    assert.deepEqual(settledRetry.result.receipt, heldIntent.receipt);
    assert.deepEqual(
      await readFile(pendingHead),
      Buffer.from(thawBytes(heldIntent.receipt.selectedHead.head)),
    );
    const settled = await readFile(f.ledger);
    const retry = await publish({
      entry: extracted,
      request: "native-evidence-genesis",
      proposal: canonical,
    });
    assert.equal(retry.status, 0, JSON.stringify(retry.result));
    assert.deepEqual(retry.result, { ...publication.result, replayed: true });
    const inspection = f.command([
      extracted,
      "inspect-candidate",
      "--candidate",
      candidate,
      "--generation",
      selected.generationId,
    ]);
    assert.equal(inspection.status, 0, inspection.stdout + inspection.stderr);
    const inspected = parseBytes(
      Buffer.from(inspection.stdout),
      validateInspectResult,
    );
    if (inspected.kind !== "inspected") assert.fail(inspection.stdout);
    assert.equal(
      inspected.files.filter(({ kind }) => kind === "control").length,
      18,
    );
    assert.deepEqual(inspected.selection, selected);
    const evidence = inspected.files.find(
      ({ path }) => path === dependency.path,
    );
    assert.equal(evidence?.kind, "retained-input");
    assert.deepEqual(evidence.bytes, dependency.bytes);
    const current = f.command([
      extracted,
      "inspect-candidate",
      "--candidate",
      candidate,
    ]);
    assert.equal(current.status, 0, current.stdout + current.stderr);
    assert.deepEqual(
      parseBytes(Buffer.from(current.stdout), validateInspectResult),
      inspected,
    );
    assert.deepEqual(await readFile(f.ledger), settled);
  },
);
