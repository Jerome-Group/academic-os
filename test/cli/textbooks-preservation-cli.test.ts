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
      await writeFile(
        join(f.shelfRoot, "00 Index.yaml"),
        "late: cli-preserved\nbooks: {}\n",
      );
      await releaseShelfBarrier(f);
      const result = await running;
      assert.equal(result.exitCode, 2, result.stderr);
      const run = await latestShelfRun(f);
      const capture = join(f.shelfRoot, run.proposal);
      if (json) {
        const report = JSON.parse(result.stdout);
        assert.equal(report.outcome, "partial");
        assert.equal(report.index, "published-unconfirmed");
        assert.deepEqual(report.mutation.captures, [capture]);
      } else {
        assert.match(result.stdout, /: partial\n/u);
        assert.match(result.stdout, /Index: published-unconfirmed/u);
        assert.ok(
          result.stdout
            .split("\n")
            .includes(`Retained index capture/proposal: ${capture}`),
        );
        assert.match(result.stdout, /Recovery:/u);
      }
      assert.equal(
        await readFile(capture, "utf8"),
        "late: cli-preserved\nbooks: {}\n",
      );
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
      const report = JSON.parse(reconciled.stdout);
      assert.equal(report.state, "partial");
      assert.equal(report.runId, run.runId);
      assert.ok(report.paths.includes(capture));
    });
  }
});
