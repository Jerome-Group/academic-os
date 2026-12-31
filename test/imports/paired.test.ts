import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { fileImports } from "../../src/curation/file.js";
import { weeklyStatus } from "../../src/imports/attempts.js";
import { observeImports } from "../../src/imports/observe.js";
import { withMorningIndex } from "../../src/routine/morning-index.js";
import { runMorningRoutine } from "../../src/routine/run-morning-routine.js";
import { changeJson, publishFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";

const start = new Date("2026-06-13T21:00:00.000Z");
const now = new Date("2026-06-13T22:00:00.000Z");
const stamp = "2026-06-13T12:00:00.000Z";

async function paired(t: TestContext, empty = false, partial = empty) {
  const { config, configPath, register } = await morningFixture(t);
  const destination = join(config.stateRoot, "library", "lecture");
  const key = "lecture",
    courseId = "one",
    siteId = sha256(courseId);
  const { schedule, schedulePath } = await publishFixture(
    config,
    configPath,
    [
      {
        key,
        courseId,
        destination,
        items: empty
          ? []
          : [
              {
                id: "notice",
                kind: "announcement",
                path: "Notice.md",
                body: "Exam room changed.",
              },
            ],
      },
    ],
    [partial ? "partial" : "complete"],
    start,
  );
  const runtime = dirname(schedulePath);
  const log = join(runtime, "logs", `${schedule.attemptId}.json`);
  await mkdir(dirname(log));
  const detail = {
    run: schedule,
    results: [
      {
        key,
        status: partial ? "partial" : "complete",
        access: empty ? "empty" : "open",
      },
    ],
  };
  await writeFile(log, JSON.stringify(detail));
  const weeklySchedulePath = join(runtime, "weekly", "latest.json");
  assert.ok(config.ntulearn);
  config.ntulearn.weeklySchedulePath = weeklySchedulePath;
  config.ntulearn.scheduledCourseIds = [courseId];
  const id = randomUUID();
  const folder = join(runtime, "weekly", id);
  await mkdir(folder, { recursive: true });
  const list = JSON.stringify({
    siteId,
    status: "complete",
    recordings: [],
    errors: [],
  });
  const frozen = join(folder, `${siteId}.json`);
  const seal = join(folder, "run.json");
  await writeFile(frozen, list);
  await writeFile(
    join(destination, "recordings.json"),
    "unchecked live gallery",
  );
  const weekly = {
    kind: "weekly",
    producer: "ntulearn",
    schemaVersion: 1,
    startedAt: stamp,
    finishedAt: stamp,
    attemptId: id,
    status: "complete",
    sites: [
      {
        siteId,
        destinationSha256: sha256(destination),
        status: "complete",
        access: "open",
        recordingsSha256: sha256(list),
      },
    ],
  };
  const publish = async () => {
    await writeFile(weeklySchedulePath, JSON.stringify(weekly));
    await writeFile(seal, JSON.stringify(weekly));
  };
  await publish();
  return {
    observe: () => observeImports(config, now),
    config,
    destination,
    log,
    detail,
    weekly,
    publish,
    weeklySchedulePath,
    frozen,
    list,
    seal,
    register,
  };
}

it("publishes verified weekly media through a nonempty partial daily outline without filing that outline", async (t) => {
  const f = await paired(t, false, true);
  const row = f.weekly.sites[0];
  assert.ok(row);
  const videoPath = join(f.destination, "clip.mp4"),
    textPath = join(f.destination, "clip.txt"),
    markdownPath = join(f.destination, "clip.md");
  const text = "Example",
    md = "## Introduction\n\nExample";
  await writeFile(videoPath, "clip");
  await writeFile(textPath, text);
  await writeFile(markdownPath, md);
  const recordings = [
    {
      id: "lecture",
      title: "Lecture",
      date: "2026-06-09",
      week: 1,
      purpose: "Lecture",
      notes: "",
      assets: [],
      videoPath,
      videoSha256: sha256("clip"),
      textPath,
      textSha256: sha256(text),
      markdownPath,
      markdownSha256: sha256(md),
    },
  ];
  const body = JSON.stringify({
    siteId: row.siteId,
    status: "complete",
    recordings,
    errors: [],
  });
  await writeFile(f.frozen, body);
  row.recordingsSha256 = sha256(body);
  await f.publish();
  const request = () => fileImports(f.config, now, { scheduled: true });
  const first = await request();
  assert.deepEqual(
    [first.modules, first.profiles, first.readerAttempts],
    [[], [], []],
  );
  assert.equal(first.imports.sites[0]?.status, "partial");
  assert.equal(first.galleries[0]?.changed, 1);
  const path = "Media Gallery/Week 1/MH2100-2026-06-09-Lecture.md";
  assert.ok(
    (
      await readFile(
        join(f.config.driveMount, "Modules/Y2S1/MH2100", path),
        "utf8",
      )
    ).includes(md),
  );
  assert.equal((await request()).galleries[0]?.changed, 0);
  await changeJson(join(f.destination, "Sync status.json"), (r) => {
    r.verification = "failed";
  });
  assert.equal((await request()).galleries.length, 0);
});

it("keeps independent weekly proof through a later daily run and rejects a changed snapshot without blocking ordinary filing", async (t) => {
  const f = await paired(t);
  const current = await f.observe();
  assert.equal(current.report.outcome, "current");
  const proof = current.verified[0]?.route.weekly;
  assert.equal(proof?.manifest, f.list);
  assert.ok(proof);
  const original = await readFile(f.register);
  const first = await fileImports(f.config, now, { scheduled: true });
  assert.equal(first.galleries[0]?.status, "complete");
  assert.equal(first.readerAttempts.length, 0);
  await writeFile(f.frozen, `${f.list} `);
  await assert.rejects(proof.confirm(), /changed/u);
  const bad = await fileImports(f.config, now, { scheduled: true });
  assert.equal(bad.imports.sites[0]?.weekly?.status, "invalid");
  assert.equal(bad.modules.length, 1);
  assert.equal(bad.galleries.length, 0);
  assert.equal(bad.readerAttempts.length, 0);
  assert.deepEqual(await readFile(f.register), original);
  await writeFile(f.frozen, f.list);
  await writeFile(f.seal, "{}");
  assert.equal((await f.observe()).report.weekly?.schedule, "unknown");
  await f.publish();
  await rm(f.seal);
  await symlink(f.weeklySchedulePath, f.seal);
  assert.equal((await f.observe()).report.weekly?.schedule, "unknown");
  await rm(f.seal);
  await f.publish();
  assert.equal((await f.observe()).report.outcome, "current");
});

it("requires a pinned roster, the same daily attempt and a matching access outcome for each site", async (t) => {
  const f = await paired(t);
  assert.ok(f.config.ntulearn);
  f.config.ntulearn.scheduledCourseIds = ["other"];
  assert.equal((await f.observe()).verified.length, 0);
  f.config.ntulearn.scheduledCourseIds = ["one"];
  const accepted = await f.observe();
  const site = accepted.verified[0];
  assert.ok(site);
  await changeJson<typeof f.detail>(f.log, (log) => {
    log.run.attemptId = randomUUID();
  });
  await assert.rejects(site.route.confirm(), /changed/u);
  assert.equal((await f.observe()).verified.length, 0);
  for (const access of ["login", "empty", "refused", "locked", "error"]) {
    await writeFile(
      f.log,
      JSON.stringify({
        ...f.detail,
        results: [{ key: "lecture", status: "complete", access }],
      }),
    );
    assert.equal((await f.observe()).verified.length, 0, access);
  }
  await rm(f.log);
  assert.equal((await f.observe()).verified.length, 0);
  assert.equal(
    (await observeImports(f.config, now, { manual: true })).verified.length,
    1,
  );
  await writeFile(f.log, JSON.stringify(f.detail));
  await changeJson(join(f.destination, "Sync status.json"), (receipt) => {
    receipt.attemptId = randomUUID();
  });
  assert.equal((await f.observe()).verified.length, 0);
});

it("accepts a verified empty daily listing only with matching access evidence", async (t) => {
  const f = await paired(t, true, false);
  const result = await f.observe();
  assert.equal(
    result.report.outcome,
    "current",
    JSON.stringify(result.report.gaps),
  );
  assert.equal(result.report.sites[0]?.access, "empty");
  assert.equal(result.verified[0]?.entries.length, 0);
  const before = await readFile(f.register);
  const morning = await runMorningRoutine(f.config, now);
  assert.deepEqual(morning.gaps, []);
  assert.equal(morning.filing?.readerCalls, 0);
  assert.deepEqual(await readFile(f.register), before);
  await changeJson<typeof f.detail>(f.log, (log) => {
    const row = log.results[0];
    assert.ok(row);
    row.access = "open";
  });
  const mismatch = await f.observe();
  assert.equal(mismatch.report.outcome, "unobserved");
  assert.equal(mismatch.verified.length, 0);
});

it("marks only a fresh empty site without other gaps as waiting for access", async (t) => {
  const f = await paired(t, true);
  const check = () => runMorningRoutine(f.config, now);
  assert.equal((await check()).waitingForAccess, false);
  await changeJson<{ unread: string[]; counts: { failures: number } }>(
    join(f.destination, "Sync status.json"),
    (r) => {
      r.unread = [];
      r.counts.failures = 1;
    },
  );
  const result = await check();
  assert.equal(result.waitingForAccess, true, JSON.stringify(result.gaps));
  assert.deepEqual(result.filing?.pending, ["lecture"]);
  assert.equal(result.filing?.readerCalls, 0);
  await rm(f.register);
  assert.equal((await check()).waitingForAccess, false);
  await rm(f.seal);
  assert.equal((await check()).waitingForAccess, false);
});

it("distinguishes empty outlines, holds stale weekly proof and rejects wrong destinations and future clocks", async (t) => {
  const f = await paired(t, true);
  const result = await f.observe();
  assert.equal(result.report.sites[0]?.access, "empty");
  assert.equal(result.report.outcome, "attention");
  assert.equal(result.verified.length, 0);
  assert.ok(result.routes[0]?.weekly);
  const before = await readFile(f.register);
  const filed = await fileImports(f.config, now, { scheduled: true });
  assert.equal(filed.galleries.length, 1);
  assert.deepEqual(
    [filed.modules, filed.profiles, filed.readerAttempts],
    [[], [], []],
  );
  assert.deepEqual(await readFile(f.register), before);
  for (const [at, expected] of [
    ["2026-06-06T12:00:00.000Z", "missed"],
    ["2026-06-14T22:00:00.000Z", "future"],
  ] as const) {
    f.weekly.startedAt = f.weekly.finishedAt = at;
    await f.publish();
    const old = await f.observe();
    assert.equal(old.report.weekly?.schedule, expected);
    assert.equal(old.routes.length, 0);
  }
  f.weekly.startedAt = f.weekly.finishedAt = stamp;
  const first = f.weekly.sites[0];
  assert.ok(first);
  first.destinationSha256 = sha256("other");
  await f.publish();
  assert.equal((await f.observe()).report.weekly?.schedule, "unknown");
  const active = {
    status: "running" as const,
    startedAt: stamp,
    finishedAt: null,
  };
  assert.equal(
    weeklyStatus(active, new Date("2026-06-13T14:59:59Z")),
    "running",
  );
  assert.equal(
    weeklyStatus(active, new Date("2026-06-13T15:00:00Z")),
    "interrupted",
  );
  assert.equal(
    weeklyStatus(active, new Date("2026-06-20T12:00:00Z")),
    "pending",
  );
});

it("excludes overlapping filing writers and resumes after the first releases its transaction", async (t) => {
  const f = await paired(t);
  await withMorningIndex(
    f.config.stateRoot,
    now,
    false,
    async () => {
      await assert.rejects(
        fileImports(f.config, now, { scheduled: true }),
        /locked/u,
      );
    },
    "filing",
  );
  assert.equal(
    (await fileImports(f.config, now, { scheduled: true })).imports.outcome,
    "current",
  );
});
