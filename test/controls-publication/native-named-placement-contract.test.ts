import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  encodePublication,
  freezeBytes,
  sha256,
} from "../../src/controls-publication/codec.js";
import type { NamedPlacementIntent } from "../../src/controls-publication/generated/native-named-placement-3.js";
import {
  readNamedPlacementRecord,
  verifyNamedPlacementApproval,
} from "../../src/controls-publication/native-named-placement-contract.js";
import {
  parseBytes,
  validateCreateResult,
  validateMixedEvent,
} from "../../src/controls-publication/schema.js";
import { subtreeOperations } from "../../src/controls-publication/native-named-placement-members.js";
import { artifact } from "../naming/fixtures.js";
import { fixture } from "./native-policy-fixture.js";

const sha = sha256(Buffer.from("synthetic binding"));

test("closed subtree operations enforce member and data budgets", () => {
  const files = Array.from({ length: 1025 }, (_, index) => ({
    kind: "copy-regular" as const,
    source: {
      kind: "regular" as const,
      pathHex: Buffer.from(`copied/folder/artifact-${index}.pdf`).toString(
        "hex",
      ),
      byteLength: 1024,
      byteSha256: sha,
    },
    classification: artifact(),
    destinationPath: `Coursework/Tutorials/File ${index}.pdf`,
  }));
  const largest = files.slice(0, 1024);
  assert.deepEqual(
    subtreeOperations(largest, "Coursework").map(({ ordinal }) => ordinal),
    largest.map((_, index) => index),
  );
  assert.throws(() => subtreeOperations(files, "Coursework"));
  const heavy = files.slice(0, 550).map((operation) => ({
    ...operation,
    source: { ...operation.source, byteLength: 5 * 1024 * 1024 },
  }));
  const wide = subtreeOperations(heavy, "Coursework");
  assert.equal(wide.length, 550);
  assert.equal(
    wide.reduce((sum, { operation }) => sum + operation.source.byteLength, 0),
    2_883_584_000,
  );
  const [first, second] = heavy;
  assert.ok(first && second);
  assert.throws(() =>
    subtreeOperations(
      [
        {
          ...first,
          source: { ...first.source, byteLength: Number.MAX_SAFE_INTEGER },
        },
        second,
      ],
      "Coursework",
    ),
  );
});

test("named placement requires an exact closed signed approval", () => {
  const key = generateKeyPairSync("ed25519");
  const packet = freezeBytes(Buffer.from("synthetic binding"));
  const binding = {
    encoding: "academic-os-named-artifact-placement-approval/1",
    requestId: "named-placement",
    authority: {
      hostSha256: sha,
      ledgerClaimSha256: sha,
      namespaceClaimSha256: sha,
      registrationSha256: sha,
      preservationPolicySha256: sha,
      approvalKeySha256: sha256(
        key.publicKey.export({ type: "spki", format: "der" }),
      ),
      writerReleaseSha256: sha,
    },
    templateAcceptanceSha256: sha,
    packet: { byteLength: packet.byteLength, byteSha256: packet.byteSha256 },
    planSha256: sha,
    operationOrdinal: 48,
    operationSha256: sha,
    sourceAdmissionSha256: sha,
    sourceReceiptSha256: sha,
    sourceManifestSha256: sha,
    sourceMemberOrdinal: 49,
    sourceMemberSha256: sha,
    sourceMtimeNs: "0",
    destinationAdmissionSha256: sha,
    destinationRootClaimSha256: sha,
    destinationPath: ["Coursework", "Tutorials", "Worked example.pdf"],
    destinationExpectation: "unselected-top-level-slot-absent",
    body: { byteLength: 346_171, byteSha256: sha },
  } satisfies NamedPlacementIntent["binding"];
  const intent = {
    schemaVersion: 3,
    kind: "native-named-placement-intent",
    binding,
    packet,
    signatureBase64: sign(
      null,
      encodePublication(binding),
      key.privateKey,
    ).toString("base64"),
  } satisfies NamedPlacementIntent;
  assert.deepEqual(readNamedPlacementRecord(encodePublication(intent)), intent);
  const approval = {
    intent,
    expected: binding,
    installedApprovalKey: key.publicKey,
  };
  assert.equal(verifyNamedPlacementApproval(approval), true);
  assert.equal(
    verifyNamedPlacementApproval({
      ...approval,
      expected: { ...binding, operationOrdinal: 45 },
    }),
    false,
  );
  assert.equal(
    verifyNamedPlacementApproval({
      ...approval,
      installedApprovalKey: generateKeyPairSync("ed25519").publicKey,
    }),
    false,
  );
  assert.throws(() =>
    readNamedPlacementRecord(
      encodePublication({
        ...intent,
        binding: {
          ...binding,
          destinationPath: ["Coursework", "Worked example.pdf"],
        },
      }),
    ),
  );
  assert.throws(() =>
    readNamedPlacementRecord(
      encodePublication({
        ...intent,
        binding: {
          ...binding,
          body: { ...binding.body, byteLength: 1_048_577 },
        },
      }),
    ),
  );
  assert.throws(() =>
    readNamedPlacementRecord(
      encodePublication({
        ...intent,
        approvalPath: "/caller/supplied",
      }),
    ),
  );
  assert.throws(() =>
    readNamedPlacementRecord(Buffer.from(JSON.stringify(intent))),
  );
  assert.equal(
    validateMixedEvent({
      schemaVersion: 1,
      sequence: 0,
      previousEventByteSha256: null,
      record: intent,
    }),
    true,
  );
});

test("matches retained placement order and rereads one claimed ordinary leaf under the owner", {
  skip: process.platform !== "darwin",
  timeout: 180_000,
}, async (t) => {
  const f = await fixture("native-named-placement-contract");
  t.diagnostic(`Retained named placement contract fixture ${f.root}`);
  const created = f.command([
    join(f.host, "publication.mjs"),
    "create-generated-candidate",
    "--request",
    "named-candidate",
    "--identity",
    f.identityPath,
  ]);
  assert.equal(created.status, 0, created.stdout + created.stderr);
  const result = parseBytes(Buffer.from(created.stdout), validateCreateResult);
  if (result.kind !== "created") assert.fail(created.stdout);

  const probe = fileURLToPath(
    new URL("./native-named-placement-probe.js", import.meta.url),
  );
  const args = [
    probe,
    join(f.host, "src/controls-publication"),
    result.candidate.candidateId,
  ];
  const staged = f.command([...args, "prepare-fixture"]);
  assert.equal(staged.status, 0, staged.stdout + staged.stderr);
  const proof = JSON.parse(staged.stdout);
  assert.equal(proof.kind, "synthetic-named-placement-claims");
  const settled = await readFile(f.ledger);
  assert.equal(
    (await f.records()).some(
      (row) =>
        row.kind === "promotion-observed" &&
        row.requestId === "named-placement",
    ),
    true,
  );
  const read = f.command([...args, "reread-fixture", staged.stdout]);
  assert.equal(read.status, 0, read.stdout + read.stderr);
  assert.deepEqual(JSON.parse(read.stdout), proof.observation);
  assert.equal(proof.observation.kind, "named-placement-file-readback");
  assert.deepEqual(proof.observation.effects, []);
  const occupied = f.command([...args, "prepare-fixture"]);
  assert.equal(occupied.status, 0, occupied.stdout + occupied.stderr);
  assert.equal(JSON.parse(occupied.stdout).kind, "recovery-required");
  assert.deepEqual(await readFile(f.ledger), settled);
  const width = f.command([...args, "verify-bounded-width"]);
  assert.equal(width.status, 0, width.stdout + width.stderr);
  assert.deepEqual(JSON.parse(width.stdout), {
    kind: "bounded-width-observed",
    children: 48,
    stagingOnly: true,
  });
});
