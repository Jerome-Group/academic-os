import assert from "node:assert/strict";
import { test } from "node:test";
import { readControls } from "../../src/controls/read-controls.js";
import {
  decodeBundle,
  generationFiles,
  moduleAggregate,
} from "../../src/controls-publication/bundle.js";
import {
  digest,
  encodePublication,
  sha256,
  thawBytes,
} from "../../src/controls-publication/codec.js";
import { PublicationFailure } from "../../src/controls-publication/failure.js";
import type { Contract9NamedArtifactBundle } from "../../src/controls-publication/generated/publication-contract-1.js";
import {
  projectSettledNamedArtifacts,
  type SettledArtifactPlacement,
} from "../../src/controls-publication/named-artifact-controls.js";
import { artifact } from "../naming/fixtures.js";
import { publicationFixture } from "./fixtures.js";

type ClassifiedPlacement = SettledArtifactPlacement & {
  operation: Extract<
    SettledArtifactPlacement["operation"],
    { kind: "copy-regular" }
  >;
};

function placement(
  suffix: string,
  content: ClassifiedPlacement["operation"]["classification"]["traits"]["content"],
): ClassifiedPlacement {
  const leaf = `named-${suffix}.pdf`;
  const body = {
    byteLength: suffix.length,
    byteSha256: sha256(Buffer.from(suffix)),
  };
  const path = ["10 Learning Materials", "10 Lecture Materials", leaf];
  const classification = artifact();
  classification.id = `artifact:${suffix}`;
  classification.source.id = `source:${suffix}`;
  classification.traits.content = content;
  const operation = {
    kind: "copy-regular" as const,
    classification,
    destinationPath: path.join("/"),
    source: body,
  };
  const parent = {
    kind: "directory" as const,
    volumeUuid: "fixture-volume",
    device: "7",
    inode: "10",
    birthtimeNs: "12",
  };
  return {
    candidateId: "candidate-fixture",
    binding: {
      operationSha256: digest(operation),
      sourceReceiptSha256: "1".repeat(64),
      sourceMemberOrdinal: 14,
    },
    operation,
    file: {
      path,
      claim: {
        object: { ...parent, kind: "regular", inode: "15" },
        location: {
          parent,
          rawNameBase64: Buffer.from(leaf).toString("base64"),
        },
        metadata: {
          uid: 501,
          gid: 20,
          mode: 0o600,
          flags: 0,
          linkCount: 1,
          aclBytesBase64: "",
          localVolume: true,
        },
      },
      body,
      modifiedNs: "13",
    },
  };
}

test("projects only owner-verified named inputs into a fully selected Contract 9 graph", () => {
  const { identity, bundle } = publicationFixture();
  const aggregate = moduleAggregate(identity);
  const known = placement("known", "questions-and-solutions");
  const unknown = placement("unknown", "unknown");
  const retainedSource = placement("retained", "unknown");
  const { destinationPath, source } = retainedSource.operation;
  const retainedOperation = {
    kind: "copy-retained-regular" as const,
    destinationPath,
    source,
  };
  const retained = {
    ...retainedSource,
    operation: retainedOperation,
    binding: {
      ...retainedSource.binding,
      operationSha256: digest(retainedOperation),
    },
  };
  const claims = [known, unknown, retained];
  const named = projectSettledNamedArtifacts("candidate-fixture", claims);
  const draft = {
    ...bundle,
    $schema: "urn:academic-os:publication-bundle:4",
    schemaVersion: 4,
    namedArtifactPlacements: [
      {
        requestId: "named-known",
        settlementSha256: known.binding.operationSha256,
      },
      {
        requestId: "named-unknown",
        settlementSha256: unknown.binding.operationSha256,
      },
    ],
  } satisfies Contract9NamedArtifactBundle;
  const decoded = decodeBundle(encodePublication(draft), aggregate);
  assert.throws(() => generationFiles(decoded, aggregate, "fixture-named"));
  const generated = generationFiles(decoded, aggregate, "fixture-named", {
    namedArtifacts: { ...named, settlementCount: 2 },
  });
  const selected = readControls({
    moduleCode: identity.moduleCode,
    files: generated.map(({ path, bytes }) => ({
      kind: "file",
      path,
      bytes: thawBytes(bytes),
    })),
  });
  if (selected.kind !== "canonical")
    assert.fail(JSON.stringify(selected.diagnostics));
  assert.equal(selected.shape.head.contractVersion, 9);
  assert.equal(selected.controls.length, 18);
  const artifactControl = selected.controls.find(
    ({ role }) => role === "artifacts",
  );
  assert.ok(artifactControl?.role === "artifacts");
  const artifacts = artifactControl.value;
  assert.equal(artifacts.role, "artifacts");
  assert.deepEqual(artifacts.sources, named.sources);
  assert.deepEqual(artifacts.artifacts, named.artifacts);
  assert.equal(named.sources.length, 2);
  assert.equal(named.artifacts.length, 1);
  assert.deepEqual(named.artifacts[0]?.traits.content, [
    "questions",
    "solutions",
  ]);
  const evidenceControl = selected.controls.find(
    ({ role }) => role === "evidence",
  );
  assert.ok(evidenceControl?.role === "evidence");
  const evidence = evidenceControl.value;
  assert.equal(evidence.role, "evidence");
  assert.deepEqual(evidence.entries.slice(-3), named.entries);
  assert.equal(named.entries[2]?.locator.kind, "module-file");
  assert.match(
    named.entries[2]?.citation ?? "",
    /path retained by its accepted plan/u,
  );
  assert.match(
    named.entries[1]?.citation ?? "",
    /classification remains unknown/u,
  );
});

test("refuses wrong candidates, altered approved files and duplicate selection", () => {
  const owned = placement("known", "other");
  const altered = {
    ...owned,
    file: {
      ...owned.file,
      body: { ...owned.file.body, byteSha256: "f".repeat(64) },
    },
  };
  const alteredOperation = {
    ...owned,
    operation: {
      ...owned.operation,
      source: { ...owned.operation.source, byteLength: 0 },
    },
  };
  const fails = (error: unknown) =>
    error instanceof PublicationFailure &&
    error.result.kind === "refused" &&
    error.result.code === "evidence-mismatch";
  assert.throws(() => projectSettledNamedArtifacts("wrong", [owned]), fails);
  assert.throws(
    () => projectSettledNamedArtifacts("candidate-fixture", [altered]),
    fails,
  );
  assert.throws(
    () => projectSettledNamedArtifacts("candidate-fixture", [alteredOperation]),
    fails,
  );
  assert.throws(
    () => projectSettledNamedArtifacts("candidate-fixture", [owned, owned]),
    fails,
  );
});
