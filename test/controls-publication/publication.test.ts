import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readControls } from "../../src/controls/index.js";
import {
  decodeBundle,
  generationFiles,
  moduleAggregate,
} from "../../src/controls-publication/bundle.js";
import {
  encodePublication,
  freezeBytes,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import { PublicationFailure } from "../../src/controls-publication/failure.js";
import type { OrphanAttempt } from "../../src/controls-publication/generated/publication-contract-1.js";
import { LedgerHistory } from "../../src/controls-publication/ledger-history.js";
import { requireGeneratedPublicationPredecessor } from "../../src/controls-publication/publication-reader.js";
import { headPath, moduleCode } from "../controls/fixtures.js";
import { contract9Fixture } from "../controls/module-data-fixtures.js";
import { publicationFixture } from "./fixtures.js";

describe("publication wire bytes and complete graph", () => {
  it("encodes UTF-8 key order with preserved arrays and rejects unsupported values", () => {
    assert.equal(
      Buffer.from(
        encodePublication({ "😀": 1, "\uE000": 2, a: [2, 1] }),
      ).toString(),
      '{"a":[2,1],"":2,"😀":1}',
    );
    for (const value of [
      NaN,
      Infinity,
      -0,
      1.5,
      undefined,
      { a: undefined },
      "\ud800",
      new Date(),
    ])
      assert.throws(() => encodePublication(value));
  });
  it("binds the actual complete 18-role reader and all immutable evidence bytes", () => {
    const fixture = publicationFixture();
    const aggregate = moduleAggregate(fixture.identity);
    const bundle = decodeBundle(fixture.bundleBytes, aggregate);
    const files = generationFiles(bundle, aggregate, "generation-synthetic");
    assert.equal(bundle.controls.length, 18);
    assert.equal(
      files.filter((file) => file.kind === "retained-input").length,
      2,
    );
    assert.deepEqual(
      thawBytes(freezeBytes(fixture.bundleBytes)),
      fixture.bundleBytes,
    );
  });
  it("writes a Contract 8 head and refuses a valid Contract 9 predecessor", () => {
    const fixture = publicationFixture();
    const aggregate = moduleAggregate(fixture.identity);
    const files = generationFiles(
      decodeBundle(fixture.bundleBytes, aggregate),
      aggregate,
      "generated-contract-eight",
    );
    const generated = files.find(({ path }) => path === headPath);
    assert.ok(generated);
    const head = JSON.parse(Buffer.from(thawBytes(generated.bytes)).toString());
    assert.equal(head.$schema, "urn:academic-os:module-head:1");
    assert.equal(head.contractVersion, 8);
    requireGeneratedPublicationPredecessor(thawBytes(generated.bytes));

    const contract9 = contract9Fixture();
    const selected = readControls({ moduleCode, files: contract9 });
    assert.ok(selected.kind === "canonical");
    assert.equal(selected.shape.head.contractVersion, 9);
    const predecessor = contract9.find(({ path }) => path === headPath);
    assert.ok(predecessor);
    assert.throws(
      () => requireGeneratedPublicationPredecessor(predecessor.bytes),
      (error: unknown) =>
        error instanceof PublicationFailure &&
        error.result.kind === "refused" &&
        error.result.code === "unsupported-effect",
    );
  });
  it("selects Contract 9 only for the matching initial bundle envelope", () => {
    const fixture = publicationFixture();
    const aggregate = moduleAggregate(fixture.identity);
    const initial = {
      ...fixture.bundle,
      $schema: "urn:academic-os:publication-bundle:2",
      schemaVersion: 2,
    };
    const nine = decodeBundle(encodePublication(initial), aggregate);
    const old = decodeBundle(fixture.bundleBytes, aggregate);
    const oldFiles = generationFiles(old, aggregate, "same-generation");
    const newFiles = generationFiles(nine, aggregate, "same-generation");
    assert.deepEqual(
      newFiles.filter(({ kind }) => kind !== "head"),
      oldFiles.filter(({ kind }) => kind !== "head"),
    );
    const head = newFiles.find(({ kind }) => kind === "head");
    assert.ok(head);
    const selected = JSON.parse(Buffer.from(thawBytes(head.bytes)).toString());
    assert.equal(selected.$schema, "urn:academic-os:module-head:2");
    assert.equal(selected.schemaVersion, 2);
    assert.equal(selected.contractVersion, 9);
    for (const invalid of [
      { ...initial, schemaVersion: 1 },
      { ...initial, $schema: fixture.bundle.$schema },
      { ...initial, nativeArtifactEffects: [{ kind: "synthetic" }] },
    ])
      assert.throws(() => decodeBundle(encodePublication(invalid), aggregate));
  });
  it("preserves supported v2 schemas in generation references and keeps verification unavailable", () => {
    const fixture = publicationFixture("Synthetic v2 controls", 2);
    const aggregate = moduleAggregate(fixture.identity);
    const files = generationFiles(
      decodeBundle(fixture.bundleBytes, aggregate),
      aggregate,
      "supported-v2",
    );
    const selected = readControls({
      moduleCode: fixture.identity.moduleCode,
      files: files.map((file) => ({
        kind: "file",
        path: file.path,
        bytes: thawBytes(file.bytes),
      })),
    });
    assert.ok(
      selected.kind === "canonical",
      JSON.stringify(selected.diagnostics),
    );
    assert.equal(selected.readiness.verification, "not-implemented");
    assert.equal(selected.shape.head.contractVersion, 8);
    assert.deepEqual(
      selected.shape.generation.controls
        .filter((ref) => ref.schema === "urn:academic-os:module-data:2")
        .map((ref) => ref.role),
      ["learning-records", "verification"],
    );
    assert.throws(() =>
      decodeBundle(
        encodePublication({
          ...fixture.bundle,
          nativeArtifactEffects: [{ path: "kit/run.mjs" }],
        }),
        aggregate,
      ),
    );
  });
  it("refuses duplicate JSON, unsafe numbers, bad byte bindings, incomplete roles and unsupported effects", () => {
    const fixture = publicationFixture();
    const aggregate = moduleAggregate(fixture.identity);
    for (const bytes of [
      Buffer.from('{"schemaVersion":1,"schemaVersion":1}'),
      Buffer.from('{"n":1e0}'),
      Buffer.from([0xff]),
    ])
      assert.throws(() => decodeBundle(bytes, aggregate));
    const missing = structuredClone(fixture.bundle);
    missing.controls.pop();
    assert.throws(() =>
      generationFiles(
        decodeBundle(encodePublication(missing), aggregate),
        aggregate,
        "missing",
      ),
    );
    const changed = structuredClone(fixture.bundle);
    const dependency = changed.dependencies[0];
    assert.ok(dependency);
    dependency.bytes.byteSha256 = "0".repeat(64);
    assert.throws(() => decodeBundle(encodePublication(changed), aggregate));
    assert.throws(() =>
      decodeBundle(
        encodePublication({
          ...fixture.bundle,
          nativeArtifactEffects: [{ path: "foreign" }],
        }),
        aggregate,
      ),
    );
  });
});

it("reads only selected ledger kinds in retained order and refuses a changed kind", () => {
  const object = {
    kind: "directory",
    volumeUuid: "fixture-volume",
    device: "1",
    inode: "2",
    birthtimeNs: "3",
  } as const;
  const retained: OrphanAttempt = {
    schemaVersion: 1,
    kind: "orphan-attempt",
    requestId: "fixture-request",
    attemptId: "fixture-first",
    location: { parent: object, rawNameBase64: "YXR0ZW1wdA==" },
    observedObject: object,
    reason: "creation-without-durable-claim",
    disposition: "retained-unadmitted",
  };
  const reads: number[] = [];
  const last = { ...retained, attemptId: "fixture-last" };
  const history = new LedgerHistory(
    () => 539,
    (index) => {
      reads.push(index);
      return index === 5 ? retained : index === 534 ? last : undefined;
    },
    (index) =>
      index === 5 || index === 534
        ? "orphan-attempt"
        : "native-evidence-intent",
  );
  assert.deepEqual(
    [...history.ofKinds(["orphan-attempt", "namespace-claimed"])],
    [retained, last],
  );
  assert.deepEqual(reads, [5, 534]);
  assert.deepEqual(
    [...history.ofKind("orphan-attempt", true)],
    [last, retained],
  );
  assert.deepEqual(reads, [5, 534, 534, 5]);
  const inconsistent = new LedgerHistory(
    () => 1,
    () => retained,
    () => "namespace-claimed",
  );
  assert.throws(
    () => [...inconsistent.ofKinds(["namespace-claimed"])],
    /another record kind/u,
  );
});
