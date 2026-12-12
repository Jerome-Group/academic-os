import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { maintenanceProcessFixture } from "../support/maintenance-process-fixture.js";

test("repository check envelope permits the declared full-check budget", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "check-budget",
    behavior: "normal",
  });
  assert.equal(fixture.report.result.passed, true);
});

test("fixture startup does not consume the maintenance lifecycle watchdog", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "repository",
    behavior: "success",
    startupDelayMs: 2100,
  });
  assert.equal(fixture.ready, true);
  assert.equal(fixture.report.result.code, 0);
  assert.ok(fixture.report.elapsedMs < 1000);
});

test("repository bounds slow log queues and retains both output streams", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "repository",
    behavior: "volume",
    logFault: "slow",
  });
  assert.ok(fixture.report.maxBuffered <= 196608);
  assert.equal(fixture.logReleased, true);
  assert.ok(fixture.report.backpressureEvents > 0);
  const log = await readFile(fixture.log);
  assert.equal(log.length, 8388644);
  assert.equal(log.filter((byte) => byte === 120).length, 4194304);
  assert.equal(log.filter((byte) => byte === 121).length, 4194304);
  assert.deepEqual(fixture.report.streams, [
    { closed: true, destroyed: true, writableFinished: true, length: 0 },
  ]);
  assert.equal(fixture.report.result.code, 0);
});

for (const logFault of [
  "paused-write",
  "paused-close",
  "paused-stall",
  "finish-stall",
] as const) {
  test(`repository closes ${logFault} without waiting past its deadline`, async (t) => {
    const fixture = await maintenanceProcessFixture(t, {
      runner: "repository",
      behavior: logFault === "finish-stall" ? "success" : "volume",
      logFault,
    });
    if (logFault === "paused-stall" || logFault === "finish-stall")
      assert.ok((fixture.report.processElapsedMs ?? Infinity) < 1000);
    assert.ok(fixture.report.streams.every((stream) => stream.closed));
    if (logFault !== "finish-stall") {
      assert.ok(fixture.report.backpressureEvents > 0);
      assert.ok(fixture.report.maxBuffered <= 196608);
    }
    if (logFault === "paused-write")
      assert.equal(fixture.report.result.error?.code, "ENOSPC");
    else if (logFault === "paused-close")
      assert.equal(
        fixture.report.result.error?.code,
        "ERR_STREAM_PREMATURE_CLOSE",
      );
    else assert.notEqual(fixture.report.result.code, 0);
  });
}

test("repository refuses a pre-existing log before starting a child", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "repository",
    behavior: "ignore-term",
    logFault: "open",
  });
  assert.deepEqual(fixture.ownedPids, []);
  await assert.rejects(readFile(fixture.marker));
  assert.equal(fixture.report.result.error?.code, "EEXIST");
  assert.equal(await readFile(fixture.log, "utf8"), "original log\n");
});

for (const logFault of ["write", "finish"] as const) {
  test(`repository drains child and log before reporting ${logFault} failure`, async (t) => {
    const fixture = await maintenanceProcessFixture(t, {
      runner: "repository",
      behavior: logFault === "write" ? "descendant" : "normal",
      logFault,
    });
    if (logFault === "write") assert.equal(fixture.ownedPids.length, 2);
    assert.equal(fixture.report.result.error?.code, "ENOSPC");
  });
}

for (const behavior of ["ignore-term", "descendant"] as const) {
  test(`repository bounds ${behavior} and drains retained pipes`, async (t) => {
    const fixture = await maintenanceProcessFixture(t, {
      runner: "repository",
      behavior,
    });
    assert.ok(fixture.ownedPids.length > 0);
    if (behavior === "descendant") assert.equal(fixture.report.result.code, 0);
    else assert.notEqual(fixture.report.result.code, 0);
    await assert.rejects(readFile(fixture.marker));
  });
}

test("repository preserves normal diagnostics and nonzero exit", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "repository",
    behavior: "normal",
  });
  assert.equal(fixture.report.result.code, 7);
  assert.match(fixture.report.result.output ?? "", /diagnostic stdout/u);
  assert.match(fixture.report.result.output ?? "", /diagnostic stderr/u);
});

test("repository reports unavailable executable without deadline residue", async (t) => {
  const fixture = await maintenanceProcessFixture(t, {
    runner: "repository",
    behavior: "normal",
    unavailable: true,
  });
  assert.deepEqual(fixture.ownedPids, []);
  assert.equal(fixture.report.result.error?.code, "ENOENT");
});
