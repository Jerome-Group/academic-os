import assert from "node:assert/strict";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { withMorningIndex } from "../../src/routine/morning-index.js";
import { runMorningRoutine } from "../../src/routine/run-morning-routine.js";
import { morningFixture } from "../fixtures/morning.js";
import { researchFixture } from "../fixtures/imports.js";
import { refreshTaskTargets } from "../../src/tasks/refresh-task-registers.js";
import {
  activeTaskRegisterTargets,
  configuredTaskTarget,
} from "../../src/tasks/configured-task-targets.js";
import { taskRegisterGeneration } from "../../src/tasks/task-refresh-receipt.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { runCli } from "../support/run-cli.js";

const before = new Date("2026-08-12T15:59:00Z");
const nextDay = new Date("2026-08-12T16:00:00Z");
const due = { status: "open", title: "Read chapter", do_date: "2026-08-13" };
const register = JSON.stringify({
  list_id: "list",
  tasks: [
    due,
    { ...due, status: "completed" },
    { ...due, status: "cancelled" },
  ],
});

test("the clock advances without reopening controls, and a changed register is retried after failure", async (t) => {
  const f = await morningFixture(t);
  await writeFile(f.register, register);
  const first = await runMorningRoutine(f.config, before);
  assert.deepEqual(first.gaps, []);
  assert.deepEqual(first.changed, []);
  assert.deepEqual(first.due, []);
  const cached = await runMorningRoutine(f.config, nextDay);
  assert.deepEqual(cached.work, { checked: 0, reused: 2 });
  assert.deepEqual(cached.changed, []);
  assert.deepEqual(cached.due, [
    { target: "Y2S1/MH2100", title: due.title, date: due.do_date },
  ]);
  await writeFile(f.register, "{}");
  const gap = await runMorningRoutine(f.config, nextDay);
  assert.equal(gap.covered, 0);
  assert.equal(gap.gaps.length, 1);
  await writeFile(f.register, register.replace("Read chapter", "Read preface"));
  const changed = await runMorningRoutine(f.config, nextDay);
  assert.equal(changed.due[0]?.title, "Read preface");
  assert.deepEqual(changed.changed, ["Y2S1/MH2100"]);
  const canonical = await readFile(f.register);
  await rm(f.index);
  const rebuilt = await runMorningRoutine(f.config, nextDay);
  assert.deepEqual(rebuilt.due, changed.due);
  assert.deepEqual(rebuilt.changed, []);
  assert.deepEqual(await readFile(f.register), canonical);
  const reread = await runMorningRoutine(
    f.config,
    new Date("2026-08-21T16:00:00Z"),
  );
  assert.deepEqual(reread.work, { checked: 2, reused: 0 });
  assert.deepEqual(reread.changed, []);
});

test("active Research remains visible with no active Module, including after a CLI rebuild", async (t) => {
  const f = await morningFixture(t);
  f.config.semesters = {
    Y2S1: { root: "Modules/Y2S1", modules: [], status: "active" },
  };
  const project = {
    folder: "Sample project",
    status: "active",
    profile: "ureca",
  } as const;
  f.config.research = { root: "Research", projects: { sample: project } };
  const admin = join(
    f.config.driveMount,
    "Research",
    project.folder,
    "00 Project Admin",
  );
  await mkdir(admin, { recursive: true });
  await writeFile(
    join(admin, "10 Project Definition.json"),
    JSON.stringify({
      contract_version: 4,
      profile: project.profile,
      project: {
        key: "sample",
        title: "Example",
        folder: project.folder,
        status: project.status,
      },
      evidence: { identity: "owner-supplied", confirmation: "confirmed" },
    }),
  );
  await writeFile(join(admin, "30 Task Register.json"), register);
  const report = await runMorningRoutine(f.config, nextDay);
  assert.deepEqual(report.gaps, []);
  assert.deepEqual(report.due, [
    { target: "Research/sample", title: due.title, date: due.do_date },
  ]);
  await writeFile(f.configPath, JSON.stringify(f.config));
  const result = await runCli(
    "routine",
    "morning",
    "--config",
    f.configPath,
    "--rebuild",
    "--json",
  );
  assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  assert.deepEqual(
    JSON.parse(result.stdout),
    JSON.parse(
      await readFile(join(f.config.stateRoot, "morning/latest.json"), "utf8"),
    ),
  );
  assert.equal(JSON.parse(result.stdout).covered, 1);
});

test("an interrupted index update rolls back and concurrent writers cannot both publish", async (t) => {
  const f = await morningFixture(t);
  await assert.rejects(
    withMorningIndex(f.config.stateRoot, before, false, async (index) => {
      await index.observe(
        "row",
        async () => "same",
        async () => ({ digest: "digest", value: 1 }),
      );
      await assert.rejects(runMorningRoutine(f.config, before), /locked/u);
      throw new Error("interrupt");
    }),
    /interrupt/u,
  );
  await withMorningIndex(f.config.stateRoot, before, false, async (index) => {
    const result = await index.observe(
      "row",
      async () => "same",
      async () => ({ digest: "digest", value: 2 }),
    );
    assert.equal(result.value, 2);
  });
  await rm(f.index);
  await symlink(f.register, f.index);
  await assert.rejects(
    runMorningRoutine(f.config, before),
    /Unsafe morning index/u,
  );
  f.config.stateRoot = f.config.driveMount;
  await assert.rejects(runMorningRoutine(f.config, before), /outside/u);
});

test("a broken Source Map or absent textbook list never hides an open Task", async (t) => {
  const f = await morningFixture(t);
  await writeFile(f.register, register);
  await writeFile(join(f.moduleRoot, writtenControlPaths.sourceMap), "{}");
  let report = await runMorningRoutine(f.config, nextDay);
  assert.equal(report.gaps.length, 1);
  assert.match(report.gaps[0] ?? "", /Source Map/u);
  assert.equal(report.due[0]?.title, due.title);
  await rm(join(f.moduleRoot, writtenControlPaths.textbookRegister));
  report = await runMorningRoutine(f.config, nextDay);
  assert.equal(report.gaps.length, 1);
  assert.match(report.gaps[0] ?? "", /Textbook Register/u);
  assert.equal(report.due[0]?.title, due.title);
});

test("provider evidence must be fresh for this register even on cache hits", async (t) => {
  const f = await morningFixture(t);
  await writeFile(f.register, register);
  const credentials = {
    scheduledRead: "/unused/read",
    interactiveWrite: "/unused/write",
  };
  f.config.tasks = { credentials };
  const target = configuredTaskTarget(f.config, {
    semester: "Y2S1",
    module: "MH2100",
  });
  const local = await target.registerStore.read();
  assert.ok(local && target.receiptStore);
  assert.equal((await runMorningRoutine(f.config, nextDay)).gaps.length, 1);
  await target.receiptStore.record({
    schemaVersion: 1,
    target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
    listId: "list",
    freshness: "fresh",
    observedAt: nextDay.toISOString(),
    generation: taskRegisterGeneration(local),
    providerSnapshot: "a".repeat(64),
    ...(target.configBinding ? { configBinding: target.configBinding } : {}),
  });
  assert.deepEqual((await runMorningRoutine(f.config, nextDay)).gaps, []);
  const stale = await runMorningRoutine(
    f.config,
    new Date(+nextDay + 61 * 60_000),
  );
  assert.equal(stale.work.checked, 0);
  assert.equal(stale.due[0]?.title, due.title);
  assert.match(stale.gaps.join(" "), /freshness/u);
  await writeFile(f.register, register.replace("chapter", "preface"));
  assert.match(
    (await runMorningRoutine(f.config, nextDay)).gaps.join(" "),
    /freshness/u,
  );
});

test("a pull stays fresh across clients only for the same reader and register target", async (t) => {
  const f = await morningFixture(t);
  const { project } = await researchFixture(f.config);
  await writeFile(
    join(project, "00 Project Admin/30 Task Register.json"),
    JSON.stringify({ list_id: "research", tasks: [] }),
  );
  await writeFile(f.register, JSON.stringify({ list_id: "module", tasks: [] }));
  f.config.tasks = {
    credentials: { scheduledRead: "/reader", interactiveWrite: "/writer" },
  };
  const operations = {
    ...f.config,
    routine: { codexPath: "/tools/codex", ghPath: "/tools/gh" },
  };
  const targets = activeTaskRegisterTargets(operations);
  const lists: string[] = [];
  const results = await refreshTaskTargets({
    targets,
    reader: {
      async listTasks({ listId }) {
        lists.push(listId);
        return [];
      },
    },
  });
  assert.deepEqual(lists, ["module", "research"]);
  assert.deepEqual(
    results.map((r) => r.freshness),
    ["fresh", "fresh"],
  );
  await writeFile(f.configPath, JSON.stringify(f.config));
  const check = () =>
    runCli("routine", "morning", "--config", f.configPath, "--json");
  const same = await check();
  assert.equal(same.exitCode, 0, same.stdout + same.stderr);
  assert.equal(JSON.parse(same.stdout).covered, 2);
  const moved = structuredClone(f.config);
  assert.ok(moved.research);
  moved.research.root = "Another project root";
  assert.notEqual(
    activeTaskRegisterTargets(moved)[1]?.configBinding,
    targets[1]?.configBinding,
  );
  f.config.tasks.credentials.scheduledRead = "/another-reader";
  await writeFile(f.configPath, JSON.stringify(f.config));
  const switched = await check();
  assert.equal(switched.exitCode, 2);
  const { work, gaps } = JSON.parse(switched.stdout);
  assert.equal(work.checked, 0);
  assert.equal(gaps.length, 2);
  assert.ok(gaps.every((line: string) => line.includes("freshness unknown")));
});
