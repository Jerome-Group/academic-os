import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { test } from "node:test";

function run(owner, ...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(
    process.execPath,
    [`.agents/skills/${owner}/run.mjs`, ...args],
    { encoding: "utf8", env, maxBuffer: 2 * 1024 * 1024, timeout: 1_200_000 },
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
  assert.ok(bytes.byteLength <= 512 * 1024, "Expected a compact skill receipt");
  return bytes;
}

function receipt(path) {
  const bytes = readReceipt(path);
  return {
    report: JSON.parse(bytes.toString("utf8")),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

test("replays Calendar completion and rejects missing mirror, journal and tombstone mutants", (t) => {
  const output = JSON.parse(run("calendar-promotion"));
  const { report, sha256 } = receipt(`${output.evidence}/receipt.json`);
  assert.equal(report.outcome, "PASS");
  for (const [label, status] of [
    ["baseline-cli", 0],
    ["missing-mirror-cli", 1],
    ["missing-journal-cli", 1],
    ["missing-tombstone-cli", 1],
    ["restored-cli", 0],
  ])
    assert.equal(
      report.checks.find((entry) => entry.label === label)?.status,
      status,
    );
  const logs = Object.fromEntries(
    [
      "baseline-cli",
      "missing-mirror-cli",
      "missing-journal-cli",
      "missing-tombstone-cli",
      "restored-cli",
    ].map((name) => [
      name,
      readReceipt(join(output.evidence, `${name}.log`)).toString("utf8"),
    ]),
  );
  t.diagnostic(JSON.stringify({ sha256, receipt: report, logs }));
});

test("replays exact Task journal identity and rejects both source mutants", (t) => {
  const output = JSON.parse(run("tasks-recovery"));
  const { report, sha256 } = receipt(`${output.out}/results.json`);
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
  t.diagnostic(JSON.stringify({ sha256, receipt: report }));
});

test("runs the guarded seed filesystem, Curation and provider schedules", (t) => {
  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const output = run("seed-ownership", "--candidate-revision", revision);
  const path = /^passed (.+\/results\.json)$/mu.exec(output)?.[1];
  const { report, sha256 } = receipt(path);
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
  const logs = Object.fromEntries(
    [
      report.journalOwnership.log,
      report.repairOwnership.log,
      report.curationOwnership.log,
    ].map((log) => [
      relative(report.evidence, log),
      readReceipt(log).toString("utf8"),
    ]),
  );
  t.diagnostic(JSON.stringify({ sha256, receipt: report, logs }));
});

test("replays ownership, exact head, parent barriers and interrupted publication recovery", async (t) => {
  const { barrierRetries, bootstrap, orphanBoundaries, runtime } = await import(
    "../.agents/skills/control-publication/runtime.mjs"
  );
  const root = realpathSync(".");
  const evidence = realpathSync(process.env.TMPDIR);
  const run = await runtime(root, evidence);
  assert.equal(run.outcome, "passed");
  assert.ok(run.coverage.length > 0);
  for (const { key } of run.coverage)
    assert.ok(
      run.schedules.some(
        (schedule) => schedule.key === key && schedule.outcome === "passed",
      ),
      key,
    );
  assert.equal(run.p5.sameOldHead, true);
  assert.equal(run.p5.pendingBeforeSuccessor, true);
  assert.equal(run.p5.inspectReadOnly, true);
  const starts = await bootstrap(root, evidence);
  const barriers = await barrierRetries(root, evidence);
  const orphan = await orphanBoundaries(root, evidence);
  assert.equal(starts.length, 5);
  assert.equal(barriers.length, 3);
  assert.equal(orphan.schedules.length, 4);
  const boundaries = [...starts, ...barriers, ...orphan.schedules];
  assert.ok(boundaries.every(({ outcome }) => outcome === "passed"));
  t.diagnostic(
    JSON.stringify({
      schedules: run.schedules.map(({ key, outcome }) => ({ key, outcome })),
      readbacks: run.readbacks,
      competingHeads: run.p5,
      boundaries,
    }),
  );
});
