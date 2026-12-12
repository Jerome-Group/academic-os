import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  pinnedDocumentPaths,
  seedTemplatePath,
} from "../../src/contract/pinned-documents.js";
import {
  digest,
  encodeCanonicalJson,
} from "../../src/controls/canonical-json.js";
import { runCliWithEnvironment } from "../support/run-cli.js";
import {
  type ArchivedFixtureFile,
  syntheticHistoricalArchive,
} from "./historical-archive-fixture.js";

const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const acceptanceOptions = { skip: process.platform !== "darwin" };

test(
  "projects the exact historical shared Preferences pin and refuses stale or local inputs",
  acceptanceOptions,
  async (t) => {
    const directory = await mkdtemp(
      join(tmpdir(), "academic-os-archive-preferences-"),
    );
    t.after(() => rm(directory, { recursive: true, force: true }));
    const packetPath = join(directory, "packet.json");
    const template = new URL(
      `../../../seed-templates/${seedTemplatePath("teachingPreferences")}`,
      import.meta.url,
    );
    const pin = await readFile(template);
    const pinSha256 = hash(pin);
    const release = hash(
      await readFile(
        new URL("../../src/controls-publication/release.json", import.meta.url),
      ),
    );
    function fixture(
      pinText = pin.toString("utf8"),
      additional: ArchivedFixtureFile[] = [],
      directories: string[] = [],
    ) {
      const archive = syntheticHistoricalArchive(
        [
          {
            path: pinnedDocumentPaths.teachingPreferences,
            text: pinText,
            reason: "reserved-control",
          },
          ...additional,
        ],
        undefined,
        directories,
      );
      return {
        acceptance: digest(archive.acceptance),
        packet: {
          ...archive.packet,
          pinBase64: Buffer.from(pinText).toString("base64"),
        },
      };
    }
    async function run(
      { packet, acceptance }: ReturnType<typeof fixture>,
      expected = pinSha256,
      unavailableOnReread?: string,
    ) {
      const bytes = Buffer.from(encodeCanonicalJson(packet));
      await writeFile(packetPath, bytes);
      const hook = Buffer.from(`
        import {promises} from "node:fs";
        import {syncBuiltinESMExports} from "node:module";
        const open = promises.open;
        let reads = 0;
        promises.open = async (file, ...options) => {
          if (file === process.env.AOS_TEST_CLOSE_PATH && ++reads === 2)
            throw Object.assign(new Error("fixture unavailable"), {code:"ENOENT"});
          return open(file,...options);
        };
        syncBuiltinESMExports();
      `).toString("base64");
      const result = await runCliWithEnvironment(
        unavailableOnReread
          ? {
              AOS_TEST_CLOSE_PATH: unavailableOnReread,
              NODE_OPTIONS: `--import=data:text/javascript;base64,${hook}`,
            }
          : {},
        "migration",
        "project-historical-preferences",
        "--input",
        packetPath,
        "--input-sha256",
        hash(bytes),
        "--release-sha256",
        release,
        "--acceptance-sha256",
        acceptance,
        "--governing-pin-sha256",
        expected,
        "--json",
      );
      assert.deepEqual(await readFile(packetPath), bytes);
      assert.deepEqual(await readFile(template), pin);
      assert.deepEqual(await readdir(directory), ["packet.json"]);
      return result;
    }
    async function refuse(
      archive: ReturnType<typeof fixture>,
      code: string,
      expected = pinSha256,
      unavailableOnReread?: string,
    ) {
      const result = await run(archive, expected, unavailableOnReread);
      assert.equal(result.exitCode, 2, result.stdout);
      assert.deepEqual(JSON.parse(result.stdout), {
        schemaVersion: 1,
        authority: "unadmitted",
        outcome: "refused",
        effects: [],
        code,
      });
    }

    const archive = fixture();
    await refuse(archive, "archive-packet-changed", pinSha256, packetPath);
    await refuse(
      archive,
      "governing-preferences-changed",
      pinSha256,
      fileURLToPath(template),
    );
    const first = await run(archive);
    assert.equal(first.exitCode, 0, first.stdout);
    assert.equal((await run(archive)).stdout, first.stdout);
    const report = JSON.parse(first.stdout);
    assert.equal(report.authority, "unadmitted");
    assert.equal(report.outcome, "projected");
    assert.deepEqual(report.effects, []);
    assert.equal(report.archive.originalProvenance, "unknown");
    assert.equal(report.archive.acceptanceSha256, archive.acceptance);
    assert.equal(report.projectionReleaseSha256, release);
    assert.equal(report.governingPin.byteSha256, pinSha256);
    assert.equal(report.localPreferences.kind, "absent-in-accepted-archive");
    const [preferences, evidence] = report.controls;
    const evidenceId = `evidence:pinned-teaching-preferences-${pinSha256}`;
    const version = `sha256:${pinSha256}`;
    assert.equal(preferences.role, "preferences");
    assert.deepEqual(preferences.sharedBundle, {
      id: "academic-os:teaching-preferences",
      version,
      byteSha256: pinSha256,
      evidence: [{ kind: "evidence", id: evidenceId }],
    });
    assert.deepEqual(preferences.refinements, []);
    assert.equal(evidence.role, "evidence");
    assert.equal(evidence.entries[0].checked.kind, "unknown");
    const path = `.academic-os/retained-inputs/${pinSha256}`;
    const frozen = {
      bytesBase64: pin.toString("base64"),
      byteLength: pin.byteLength,
      byteSha256: pinSha256,
    };
    assert.deepEqual(report.dependencies, [
      { kind: "retained-original", evidenceId, path, bytes: frozen },
      {
        kind: "shared-preferences",
        id: "academic-os:teaching-preferences",
        version,
        path,
        bytes: frozen,
      },
    ]);

    await refuse(archive, "governing-preferences-mismatch", "0".repeat(64));
    await refuse(
      fixture("Different archived pin\n"),
      "governing-preferences-mismatch",
    );
    await refuse(
      {
        ...archive,
        packet: {
          ...archive.packet,
          pinBase64: Buffer.from("Different supplied bytes").toString("base64"),
        },
      },
      "preferences-custody-mismatch",
    );
    for (const path of [
      "70 Learning/preferences.local.md",
      "70 Learning/Preferences.Local.md",
    ])
      await refuse(
        fixture(undefined, [
          {
            path,
            text: "Synthetic optional overlay",
            reason: "unchanged-material",
          },
        ]),
        "local-preferences-present",
      );
    await refuse(
      fixture(undefined, [], ["70 Learning/ｐreferences.local.md"]),
      "local-preferences-present",
    );
  },
);
