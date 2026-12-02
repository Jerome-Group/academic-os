import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { learningWorkspaceRoot } from "../../src/contract/learning-workspace.js";
import {
  pinnedDocumentPaths,
  seedTemplatePath,
} from "../../src/contract/pinned-documents.js";
import {
  digest,
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import type { Evidence } from "../../src/controls/generated/module-data-1.js";
import type { PublicationBundle } from "../../src/controls-publication/index.js";
import type { projectHistoricalArchiveEvidence } from "../../src/migration/historical-archive-evidence-join.js";
import { runCli } from "../support/run-cli.js";
import { syntheticHistoricalControllers } from "./historical-archive-fixture.js";

test("joins only the exact archive evidence and its governing Preferences pin", {
  skip: process.platform !== "darwin",
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "archive-evidence-join-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "packet.json");
  const release = sha256(
    await readFile(
      new URL("../../src/controls-publication/release.json", import.meta.url),
    ),
  );
  const pin = await readFile(
    new URL(
      `../../../seed-templates/${seedTemplatePath("teachingPreferences")}`,
      import.meta.url,
    ),
  );
  const pinSha256 = sha256(pin);
  const pinController = {
    path: pinnedDocumentPaths.teachingPreferences,
    reason: "reserved-control",
    text: pin.toString("utf8"),
  } as const;
  const archive = syntheticHistoricalControllers({ extra: [pinController] });
  const acceptance = digest(archive.acceptance);
  const packet = { ...archive.packet, pinBase64: pin.toString("base64") };
  async function invoke(value: unknown, expectedAcceptance = acceptance) {
    const bytes = encodeCanonicalJson(value);
    await writeFile(path, bytes);
    const result = await runCli(
      "migration",
      "project-historical-controllers",
      "--input",
      path,
      "--input-sha256",
      sha256(bytes),
      "--release-sha256",
      release,
      "--acceptance-sha256",
      expectedAcceptance,
      "--governing-pin-sha256",
      pinSha256,
      "--json",
    );
    assert.deepEqual(await readFile(path), Buffer.from(bytes));
    assert.deepEqual(await readdir(directory), ["packet.json"]);
    return result;
  }
  async function refuse(
    value: unknown,
    code: string,
    expectedAcceptance = acceptance,
  ) {
    const result = await invoke(value, expectedAcceptance);
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      authority: "unadmitted",
      effects: [],
      code,
    });
  }

  const success = await invoke(packet);
  assert.equal(success.exitCode, 0, success.stdout);
  assert.equal((await invoke(packet)).stdout, success.stdout);
  const result: ReturnType<typeof projectHistoricalArchiveEvidence> =
    JSON.parse(success.stdout);
  if (result.outcome !== "projected") assert.fail(success.stdout);
  assert.equal(result.scope, "historical-controllers-and-shared-preferences");
  assert.equal(result.authority, "unadmitted");
  assert.deepEqual(result.effects, []);
  assert.equal(result.archive.acceptanceSha256, acceptance);
  assert.equal(result.archive.originalProvenance, "unknown");
  assert.equal(result.projectionReleaseSha256, release);
  assert.equal(result.packetSha256, digest(packet));
  assert.equal(
    result.projections.controllers.packetSha256,
    digest(archive.packet),
  );
  assert.equal(result.localPreferences.kind, "absent-in-accepted-archive");
  assert.deepEqual(
    result.controls.map(({ role }) => role),
    ["definition", "profile", "curation", "evidence", "preferences"],
  );
  assert.equal(result.controls[3].entries.length, 4);
  assert.equal(new Set(result.controls[3].entries.map(({ id }) => id)).size, 4);
  const expected = [
    ...Object.values(archive.controllers).map((text) => Buffer.from(text)),
    pin,
  ];
  assert.equal(result.dependencies.length, 5);
  for (const [index, bytes] of expected.entries()) {
    const dependency: PublicationBundle["dependencies"][number] | undefined =
      result.dependencies[index];
    const entry: Evidence | undefined = result.controls[3].entries[index];
    assert.ok(entry && dependency?.kind === "retained-original");
    assert.equal(dependency.evidenceId, entry.id);
    assert.equal(
      dependency.path,
      `.academic-os/retained-inputs/${sha256(bytes)}`,
    );
    assert.equal(dependency.bytes.byteSha256, sha256(bytes));
    assert.deepEqual(
      Buffer.from(dependency.bytes.bytesBase64, "base64"),
      bytes,
    );
  }
  const shared = result.dependencies[4];
  assert.ok(shared?.kind === "shared-preferences");
  assert.deepEqual(shared.bytes, result.dependencies[3]?.bytes);

  const local = syntheticHistoricalControllers({
    extra: [
      pinController,
      {
        path: `${learningWorkspaceRoot}/preferences.local.md`,
        reason: "unchanged-material",
        text: "Synthetic overlay.",
      },
    ],
  });
  await refuse(
    { ...local.packet, pinBase64: packet.pinBase64 },
    "local-preferences-present",
    digest(local.acceptance),
  );
  await refuse(
    { ...packet, acceptanceRecordBase64: local.packet.acceptanceRecordBase64 },
    "archive-acceptance-mismatch",
    digest(local.acceptance),
  );
  await refuse(
    {
      ...packet,
      pinBase64: Buffer.from("Borrowed synthetic pin.").toString("base64"),
    },
    "preferences-custody-mismatch",
  );
  await refuse(
    { ...packet, alternateAcceptance: local.acceptance },
    "invalid-input",
  );
});
