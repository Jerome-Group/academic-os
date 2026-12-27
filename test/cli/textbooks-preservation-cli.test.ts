import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { runCli, runCliWithEnvironment } from "../support/run-cli.js";
import {
  compileShelfInterposer,
  latestShelfRun,
  releaseShelfBarrier,
  type ShelfProcessFixture,
  shelfProcessFixture,
  waitShelfBarrier,
} from "../support/shelf-process-fixture.js";

const fixtures: ShelfProcessFixture[] = [];
afterEach(async () => {
  await Promise.all(
    fixtures.splice(0).map((f) => rm(f.root, { recursive: true, force: true })),
  );
});

describe("Shelf CLI preservation and recovery", () => {
  for (const json of [true, false]) {
    it(`catch-up reports partial publication and exits nonzero in ${json ? "JSON" : "human"} output`, async () => {
      const f = await shelfProcessFixture({
        existingIndex: true,
      });
      fixtures.push(f);
      const config = join(f.root, "config.json");
      await writeFile(
        config,
        JSON.stringify({
          driveMount: f.driveMount,
          stateRoot: f.stateRoot,
          textbooks: { shelfRoot: "shelf" },
        }),
      );
      const library = await compileShelfInterposer(f.root);
      const running = runCliWithEnvironment(
        {
          NODE_OPTIONS: `--import=${f.preload}`,
          SHELF_TEST_CONTROL: f.control,
          SHELF_TEST_TARGET: "00 Index.yaml",
          SHELF_TEST_INTERPOSER: library,
        },
        "textbooks",
        "catch-up",
        "--config",
        config,
        "--apply",
        ...(json ? ["--json"] : []),
      );
      await waitShelfBarrier(f);
      const late = "late: cli-preserved\nbooks: {}\n";
      await writeFile(join(f.shelfRoot, "00 Index.yaml"), late);
      await releaseShelfBarrier(f);
      const result = await running;
      assert.equal(result.exitCode, 2, result.stderr);
      const run = await latestShelfRun(f);
      const capture = join(f.shelfRoot, run.proposal);
      if (json) {
        const report = JSON.parse(result.stdout);
        assert.equal(report.outcome, "partial");
        assert.equal(report.index, "published-unconfirmed");
        assert.equal(report.mutation.journal, run.path);
        assert.deepEqual(report.mutation.captures, [capture]);
      } else {
        assert.match(result.stdout, /: partial\n/u);
        assert.match(result.stdout, /Index: published-unconfirmed/u);
        assert.ok(
          result.stdout
            .split("\n")
            .includes(`Retained index capture/proposal: ${capture}`),
        );
        const recovery = /^Recovery: (.+)$/mu.exec(result.stdout)?.[1];
        assert.ok(recovery);
        assert.equal(JSON.parse(recovery).journal, run.path);
      }
      assert.equal(await readFile(capture, "utf8"), late);
      const reconciled = await runCli(
        "textbooks",
        "reconcile",
        "--config",
        config,
        "--run",
        run.runId,
        "--json",
      );
      assert.equal(reconciled.exitCode, 2, reconciled.stderr);
      const observation = JSON.parse(reconciled.stdout);
      assert.equal(observation.state, "partial");
      assert.equal(observation.runId, run.runId);
      assert.equal(observation.journal, run.path);
      assert.ok(observation.paths.includes(capture));
    });
  }
});
