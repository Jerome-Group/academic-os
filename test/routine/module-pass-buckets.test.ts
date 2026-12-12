import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderModulePassSummary } from "../../src/commands/render-module-pass-summary.js";
import {
  MODULE_PASS_SCHEMA,
  type ModulePassOutcome,
  readModulePassOutcome,
  renderMorningReport,
} from "../../src/routine/index.js";
import { failedModulePass } from "../../src/routine/routine-failure.js";
import { syntheticMaintenanceCoverage } from "../fixtures/maintenance-coverage.js";

const buckets = [
  "maintenance",
  "curated",
  "rederived",
  "superseded",
  "withdrawn",
  "parked",
  "docWrites",
  "failures",
  "noted",
] as const;

const empty: ModulePassOutcome = {
  maintenance: syntheticMaintenanceCoverage(),
  curated: [],
  rederived: [],
  superseded: [],
  withdrawn: [],
  parked: [],
  docWrites: [],
  failures: [],
  noted: [],
};

function words(bucket: string): string {
  return bucket.replace(/(?<=[a-z])(?=[A-Z])/gu, " ").toLowerCase();
}

describe("the buckets a module pass reports", () => {
  it("is the same list in the schema the harness enforces", () => {
    assert.deepEqual(MODULE_PASS_SCHEMA.required, buckets);
    assert.deepEqual(Object.keys(MODULE_PASS_SCHEMA.properties), [...buckets]);
  });

  it("is the same list the parser reads and a dead session reports", () => {
    assert.deepEqual(
      Object.keys(readModulePassOutcome(JSON.stringify(empty))),
      [...buckets],
    );
    assert.deepEqual(Object.keys(failedModulePass(new Error("gone"), "x")), [
      ...buckets,
    ]);
  });

  it("is the same list the morning report and the terminal summary count", () => {
    const module = {
      semester: "Y2S1",
      module: "AB1234",
      artifacts: "/state/routine/sessions/2026-08-23/AB1234",
      ...empty,
    };
    const report = renderMorningReport({
      date: "2026-08-23",
      prelude: [],
      modules: [module],
      purge: { sessions: [], reports: [] },
    });
    const summary = renderModulePassSummary(module);

    for (const bucket of buckets) {
      const title = words(bucket);
      if (bucket === "maintenance") {
        assert.ok(report.includes("- Maintenance coverage — 9"));
        assert.ok(summary.includes("9 maintenance (9 checked)"));
        continue;
      }
      assert.ok(
        report.includes(
          `- ${title.charAt(0).toUpperCase()}${title.slice(1)} — 0`,
        ),
        `the morning report renders no ${bucket} bucket`,
      );
      assert.ok(
        summary.includes(`0 ${title}`),
        `the terminal summary counts no ${bucket}`,
      );
    }
  });
});
