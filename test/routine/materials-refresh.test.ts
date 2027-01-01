import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileImports } from "../../src/curation/file.js";
import { filingDue } from "../../src/routine/material-trigger.js";
import { refreshMaterials } from "../../src/routine/materials-refresh.js";
import { publishFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";

it("pulls ordinary materials before filing and respects the handoff, busy jobs and approval changes", async () => {
  const calls: string[][] = [];
  const run = async (file: string, args: string[]) => {
    calls.push([file, ...args]);
    return 0;
  };
  const pair = async () => ({
    launcher: "/fixture/ntulearn",
    approval: "current",
  });
  const idle = async () => ({
    "academic-os.morning-routine": "loaded",
    "ntulearn.watchdog": "idle",
  });
  const at = new Date("2027-01-02T00:00:00Z");
  for (const time of ["2027-01-01T16:00:00Z", "2027-01-01T22:04:59Z"])
    assert.equal(
      await refreshMaterials("fixture", new Date(time), run, pair, idle),
      0,
    );
  assert.equal(
    await refreshMaterials("fixture", at, run, pair, async () => ({
      ...(await idle()),
      "ntulearn.weekly": "state = running",
    })),
    75,
  );
  assert.equal(
    await refreshMaterials("fixture", at, run, pair, async () => ({})),
    1,
  );
  assert.deepEqual(calls, []);
  assert.equal(
    await refreshMaterials("fixture", at, run, pair, idle, async () => true),
    0,
  );
  assert.deepEqual(calls, [
    ["/fixture/ntulearn", "watchdog"],
    [
      "/bin/launchctl",
      "kickstart",
      `gui/${process.getuid?.()}/com.jerome-group.academic-os.morning-routine`,
    ],
  ]);
  let count = 0;
  assert.equal(
    await refreshMaterials(
      "fixture",
      at,
      run,
      async () => ({ ...(await pair()), approval: String(count++) }),
      idle,
    ),
    1,
  );
  assert.equal(calls.length, 3);
});

it("triggers one full filing pass for new editions after an hour and ignores fresh attempts with unchanged content", async (t) => {
  const f = await morningFixture(t);
  const logs = join(f.config.stateRoot, "logs");
  await mkdir(logs, { recursive: true });
  const base = Date.parse("2027-01-02T00:00:00Z");
  async function pull(minutes: number, ids: string[]) {
    const now = new Date(base + minutes * 60000);
    const { schedule } = await publishFixture(
      f.config,
      f.configPath,
      [
        {
          key: "lecture",
          courseId: "main",
          destination: join(f.config.stateRoot, "library", "lecture"),
          items: ids.map((id) => ({ id, path: `Videos/${id}.mp4`, body: id })),
        },
      ],
      [],
      now,
    );
    assert.ok(f.config.ntulearn);
    f.config.ntulearn.scheduledCourseIds = ["main"];
    await writeFile(
      join(logs, `${schedule.attemptId}.json`),
      JSON.stringify({
        run: schedule,
        results: [{ key: "lecture", status: "complete", access: "open" }],
      }),
    );
    return now;
  }
  const first = await pull(0, ["one"]);
  assert.equal(await filingDue(f.config, first), true);
  const run = await fileImports(f.config, first, { scheduled: true });
  assert.equal(run.modules.length, 1, run.gaps.join(" "));
  assert.equal(
    await filingDue(f.config, await pull(30, ["one", "two"])),
    false,
  );
  const due = await pull(60, ["one", "two", "three"]);
  assert.equal(await filingDue(f.config, due), true);
  assert.equal(await filingDue(f.config, due), false);
  const pass = await fileImports(f.config, due, { scheduled: true });
  assert.equal(pass.modules[0]?.recorded, 2, pass.gaps.join(" "));
  assert.equal(
    await filingDue(f.config, await pull(120, ["three", "two", "one"])),
    false,
  );
});
