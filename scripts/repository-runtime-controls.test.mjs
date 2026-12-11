import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import { test } from "node:test";

function run(owner, ...args) {
  const child = spawnSync(
    process.execPath,
    [`.agents/skills/${owner}/run.mjs`, ...args],
    { encoding: "utf8", maxBuffer: 2 * 1024 * 1024, timeout: 1_200_000 },
  );
  const output = child.stdout ?? "";
  assert.equal(
    child.status,
    0,
    child.error?.message ?? `${output}${child.stderr}`,
  );
  return output;
}

function readReceipt(path) {
  assert.ok(
    path && isAbsolute(path),
    "The skill must report its evidence path",
  );
  const target = realpathSync(path);
  const parent = realpathSync(process.env.TMPDIR);
  const nested = relative(parent, target);
  assert.ok(
    nested &&
      nested !== ".." &&
      !nested.startsWith(`..${sep}`) &&
      !isAbsolute(nested),
  );
  const bytes = readFileSync(target);
  return {
    report: JSON.parse(bytes.toString("utf8")),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

test("replays Calendar completion and rejects missing mirror and journal mutants", (t) => {
  const output = JSON.parse(run("calendar-promotion"));
  const { report, sha256 } = readReceipt(`${output.evidence}/receipt.json`);
  assert.equal(report.outcome, "PASS");
  for (const [label, status] of [
    ["baseline-cli", 0],
    ["missing-mirror-cli", 1],
    ["missing-journal-cli", 1],
    ["restored-cli", 0],
  ])
    assert.equal(
      report.checks.find((entry) => entry.label === label)?.status,
      status,
    );
  t.diagnostic(JSON.stringify({ sha256, checks: report.checks }));
});

test("replays exact Task journal identity and rejects both source mutants", (t) => {
  const output = JSON.parse(run("tasks-recovery"));
  const { report, sha256 } = readReceipt(`${output.out}/results.json`);
  assert.deepEqual(output.mutationsDetected, ["task-id", "plan-digest"]);
  for (const key of ["positive", "restored"]) {
    assert.equal(report[key].status, 0);
    assert.equal(JSON.parse(report[key].stdout).schedules, 30);
  }
  for (const result of Object.values(report.mutations)) {
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      /exact journal identity mutation must be rejected/u,
    );
  }
  t.diagnostic(JSON.stringify({ sha256, mutations: output.mutationsDetected }));
});

test("runs the guarded seed filesystem, Curation and provider schedules", (t) => {
  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const output = run("seed-ownership", "--candidate-revision", revision);
  const path = /^passed (.+\/results\.json)$/mu.exec(output)?.[1];
  const { report, sha256 } = readReceipt(path);
  assert.equal(report.outcome, "passed");
  assert.equal(report.sourceRevision, revision);
  assert.equal(report.finalSourceRevision, revision);
  assert.equal(report.product.length, 34);
  assert.ok(report.product.every(({ outcome }) => outcome === "passed"));
  assert.equal(report.protocolPrerequisites.tests, 4);
  assert.equal(report.journalOwnership.outcome, "passed");
  assert.equal(report.repairOwnership.loserProviderCalls, 0);
  assert.equal(report.curationOwnership.outcome, "passed");
  assert.equal(report.curationOwnership.tests, 10);
  assert.equal(report.curationOwnership.processes.live, 0);
  assert.deepEqual(report.survivingPids, []);
  t.diagnostic(
    JSON.stringify({
      sha256,
      sourceRevision: revision,
      schedules: report.product.length,
      protocols: report.protocolPrerequisites.tests,
      journalTests: report.journalOwnership.tests,
      curationTests: report.curationOwnership.tests,
    }),
  );
});
