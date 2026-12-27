import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { taskRegisterPath } from "../../src/contract/task-register.js";
import { taskExecutionSnapshot } from "../../src/tasks/task-execution-plan.js";
import {
  seededTaskRegister,
  writeTaskModuleDefinition,
} from "../fixtures/task-register.js";

import { runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];
const fakeTasksPreload = new URL(
  "../support/fake-tasks-preload.js",
  import.meta.url,
).href;

const seededRows = [
  {
    task_id: "ticked",
    title: "Read chapter",
    do_date: "2026-08-21",
    status: "open",
    notes: "Deadline Friday",
    provenance: {
      assessment: "Midterm",
      source: "Announcements",
      milestone: "Submission",
    },
  },
  {
    task_id: "removed",
    title: "Print the notes",
    do_date: "2026-08-22",
    status: "open",
  },
  { task_id: "purged", title: "Collect the handout", status: "open" },
  {
    title: "Draft the summary",
    do_date: "2026-08-25",
    status: "open",
    provenance: { source: "Session decision" },
  },
];
const seededRegister = JSON.stringify({
  list_id: "first-list",
  tasks: seededRows,
});

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

function pullSecond(fixture: TasksFixture) {
  return async (expected = 0) => {
    const result = await runTasksRefresh(
      fixture,
      "--semester",
      "Y2S1",
      "--module",
      "MH2101",
      "--json",
    );
    assert.equal(result.exitCode, expected, result.stdout + result.stderr);
    const row = JSON.parse(result.stdout).modules[0];
    assert.equal(row.freshness, expected ? "stale" : "fresh");
    const state = join(dirname(fixture.configPath), "State");
    assert.equal(
      (await readdir(state)).some((name) => name.endsWith(".hint")),
      false,
    );
    const snapshots = (await readdir(join(state, "task-recovery")))
      .filter((name) => name.endsWith(".json"))
      .sort();
    return { ...row, snapshots };
  };
}
describe("academic-os tasks refresh", () => {
  it("reuses only an exact verified pull and never publishes changed state without recovery", async () => {
    const fixture = await setupFixture();
    const register = fixture.registers.MH2101;
    const state = join(dirname(fixture.configPath), "State");
    const recovery = join(state, "task-recovery");
    const refresh = pullSecond(fixture);
    await writeFile(
      register,
      JSON.stringify({
        list_id: "second-list",
        tasks: [
          { task_id: "second-task", title: "Plan the week", status: "open" },
        ],
      }),
    );
    const first = await refresh();
    assert.equal(first.snapshots.length, 1);
    const removed = first.snapshots[0];
    assert.ok(removed);
    assert.equal(`${first.receipt.recoveryId}.json`, removed);
    await rm(join(recovery, removed));
    const restored = await refresh();
    assert.equal(restored.snapshots.length, 1);
    assert.notEqual(restored.receipt.recoveryId, first.receipt.recoveryId);
    const id = restored.snapshots[0];
    assert.ok(id);
    const original = await readFile(register);
    const path = join(recovery, id);
    const before = await readFile(path);
    const unrelated = join(
      recovery,
      "11111111-1111-4111-8111-111111111111.json",
    );
    await writeFile(unrelated, "invalid unrelated history", { mode: 0o600 });
    assert.equal((await refresh()).snapshots.length, 2);
    assert.deepEqual(await readFile(path), before);
    const prior = await readProvider(fixture);
    prior.tasks["second-list"] = [
      { id: "second-task", title: "New plan", status: "needsAction" },
    ];
    await writeProvider(fixture, prior);
    await refresh(2);
    assert.deepEqual(await readFile(register), original);
    await rm(unrelated);
    assert.equal((await refresh()).snapshots.length, 2);
    assert.match(await readFile(register, "utf8"), /New plan/u);
    assert.ok(
      (await readProvider(fixture)).requests.every(
        (row) => row.method === "GET",
      ),
    );
  });

  it("checks journals and historical evidence before accepting changes after a quiet pull", async () => {
    const fixture = await setupFixture();
    const state = join(dirname(fixture.configPath), "State");
    const recovery = join(state, "task-recovery");
    const register = fixture.registers.MH2101;
    await writeFile(register, '{"list_id":"second-list","tasks":[]}');
    const refresh = pullSecond(fixture);
    const id = (await refresh()).snapshots[0];
    assert.ok(id);
    const file = join(recovery, id);
    const before = await readFile(file, "utf8");
    const originalRegister = await readFile(register, "utf8");
    const corruptSnapshot = before.replace("Plan the week", "Unverified edit");
    assert.notEqual(corruptSnapshot, before);
    await writeFile(file, corruptSnapshot);
    await refresh(2);
    assert.equal(await readFile(register, "utf8"), originalRegister);
    const provider = await readProvider(fixture);
    provider.tasks["second-list"] = [
      { id: "second-task", title: "Replan", status: "needsAction" },
    ];
    await writeProvider(fixture, provider);
    await refresh(2);
    assert.equal(await readFile(file, "utf8"), corruptSnapshot);
    assert.equal(await readFile(register, "utf8"), originalRegister);
    await writeFile(file, before);
    const history = join(state, "task-operations");
    await mkdir(history, { recursive: true, mode: 0o700 });
    const journal = join(history, `${"a".repeat(64)}.json`);
    await writeFile(journal, "{}", { mode: 0o600 });
    await refresh(2);
    assert.equal(await readFile(register, "utf8"), originalRegister);
    assert.equal(await readFile(file, "utf8"), before);
    await rm(journal);
    await refresh();
    const { tasks } = JSON.parse(await readFile(register, "utf8"));
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].task_id, "second-task");
    assert.equal(tasks[0].title, "Replan");
  });

  it("refreshes the direct JSON register and leaves an unchanged replay byte-identical", async () => {
    const fixture = await setupFixture();
    const path = fixture.registers.MH2100;
    await writeFile(path, seededRegister);
    const refresh = () =>
      runTasksRefresh(
        fixture,
        "--semester",
        "Y2S1",
        "--module",
        "MH2100",
        "--json",
      );
    const result = await refresh();
    assert.equal(result.exitCode, 0, JSON.stringify(result));
    assert.equal(JSON.parse(result.stdout).modules[0].freshness, "fresh");
    const updated = await readFile(path, "utf8");
    assert.deepEqual(JSON.parse(updated).tasks[0], {
      ...seededRows[0],
      title: "Read chapter after the lecture",
      do_date: "2026-08-24",
      status: "completed",
    });
    const observed = await lstat(path);
    const repeated = await refresh();
    assert.equal(repeated.exitCode, 0, JSON.stringify(repeated));
    assert.equal(await readFile(path, "utf8"), updated);
    assert.equal((await lstat(path)).ino, observed.ino);
    assert.equal((await lstat(path)).mtimeMs, observed.mtimeMs);
    const provider = await readProvider(fixture);
    assert.ok(provider.requests.length >= 2);
    assert.ok(provider.requests.every(({ method }) => method === "GET"));
  });

  it("lands ticks, date changes, additions and cancellations without writing to Google", async () => {
    const fixture = await setupFixture();
    await writeFile(fixture.registers.MH2100, seededRegister);
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const jsonResult = await runTasksRefresh(fixture, "--json");

    assert.equal(jsonResult.exitCode, 0, JSON.stringify(jsonResult));
    const report = JSON.parse(jsonResult.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.command, "tasks refresh");
    assert.equal(report.outcome, "refreshed");
    const {
      generation,
      providerSnapshot,
      observedAt,
      receipt,
      ...legacyReport
    } = report.modules[0];
    assert.match(generation, /^[a-f0-9]{64}$/u);
    assert.equal(
      providerSnapshot,
      taskExecutionSnapshot(
        (await readProvider(fixture)).tasks["first-list"] ?? [],
      ),
    );
    assert.equal(receipt.schemaVersion, 1);
    assert.deepEqual(receipt.target, {
      kind: "module",
      key: "Y2S1/MH2100",
      title: "MH2100",
    });
    assert.equal(receipt.listId, "first-list");
    assert.equal(receipt.freshness, "fresh");
    assert.equal(receipt.generation, generation);
    assert.equal(receipt.providerSnapshot, providerSnapshot);
    assert.equal(receipt.observedAt, observedAt);
    assert.equal(receipt.lastSuccess.generation, generation);
    assert.deepEqual(legacyReport, {
      semester: "Y2S1",
      module: "MH2100",
      freshness: "fresh",
      listId: "first-list",
      counts: {
        tasks: 5,
        open: 2,
        completed: 1,
        cancelled: 2,
        unpushed: 1,
      },
      changes: { added: 1, updated: 1, cancelled: 2 },
    });

    assert.deepEqual(
      JSON.parse(await readFile(fixture.registers.MH2100, "utf8")),
      {
        list_id: "first-list",
        tasks: [
          {
            ...seededRows[0],
            title: "Read chapter after the lecture",
            do_date: "2026-08-24",
            status: "completed",
          },
          { ...seededRows[1], status: "cancelled" },
          { ...seededRows[2], status: "cancelled" },
          seededRows[3],
          {
            task_id: "added-on-the-phone",
            title: "Buy the textbook",
            do_date: "2026-08-30",
            status: "open",
          },
        ],
      },
    );

    const provider = await readProvider(fixture);
    assert.ok(
      provider.requests.every(
        ({ method, credential, scopes }) =>
          method === "GET" &&
          credential === fixture.readCredential &&
          scopes.length === 1 &&
          scopes[0] === "https://www.googleapis.com/auth/tasks.readonly",
      ),
    );
    assert.ok(
      provider.requests.every(
        ({ params }) =>
          params?.showCompleted === true &&
          params?.showDeleted === true &&
          params?.showHidden === true,
      ),
    );
  });

  it("cancels a row on the pull after the one that first mirrored it", async () => {
    const fixture = await setupFixture();
    await writeFile(
      fixture.registers.MH2100,
      '{"list_id":"first-list","tasks":[]}\n',
    );
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const first = await runTasksRefresh(fixture, "--json");

    assert.equal(first.exitCode, 0, JSON.stringify(first));
    assert.deepEqual(JSON.parse(first.stdout).modules[0].changes, {
      added: 2,
      updated: 0,
      cancelled: 0,
    });
    assert.match(
      await readFile(fixture.registers.MH2100, "utf8"),
      /"task_id": "added-on-the-phone"/u,
    );

    const provider = await readProvider(fixture);
    provider.tasks["first-list"] = [
      ...(provider.tasks["first-list"] ?? []).filter(
        ({ id }) => id !== "added-on-the-phone",
      ),
      { id: "added-on-the-phone", title: "Buy the textbook", deleted: true },
    ];
    await writeProvider(fixture, provider);

    const second = await runTasksRefresh(fixture, "--json");

    assert.equal(second.exitCode, 0, JSON.stringify(second));
    assert.deepEqual(JSON.parse(second.stdout).modules[0].changes, {
      added: 0,
      updated: 0,
      cancelled: 1,
    });
    const contents = JSON.parse(
      await readFile(fixture.registers.MH2100, "utf8"),
    );
    assert.deepEqual(
      contents.tasks.find(
        (row: { task_id?: string }) => row.task_id === "added-on-the-phone",
      ),
      {
        task_id: "added-on-the-phone",
        title: "Buy the textbook",
        do_date: "2026-08-30",
        status: "cancelled",
      },
    );
  });

  it("invents no row for a task deleted before any pull mirrored it", async () => {
    const fixture = await setupFixture();
    await writeFile(
      fixture.registers.MH2100,
      '{"list_id":"first-list","tasks":[]}\n',
    );
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const result = await runTasksRefresh(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.modules[0].counts.tasks, 2);
    assert.equal(report.modules[0].counts.cancelled, 0);
    assert.doesNotMatch(
      await readFile(fixture.registers.MH2100, "utf8"),
      /removed/u,
    );
  });

  it("reads every page of a long list", async () => {
    const fixture = await setupFixture();
    await writeFile(
      fixture.registers.MH2100,
      '{"list_id":"first-list","tasks":[]}\n',
    );
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );
    const provider = await readProvider(fixture);
    provider.taskPageSizes = { "first-list": 2 };
    await writeProvider(fixture, provider);

    const result = await runTasksRefresh(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    assert.equal(JSON.parse(result.stdout).modules[0].counts.tasks, 2);
    const register = JSON.parse(
      await readFile(fixture.registers.MH2100, "utf8"),
    );
    assert.deepEqual(
      register.tasks.map(({ task_id }: { task_id: string }) => task_id).sort(),
      ["added-on-the-phone", "ticked"],
    );
    assert.deepEqual(
      (await readProvider(fixture)).requests
        .filter(({ url }) => url.includes("first-list"))
        .map(({ params }) => params?.pageToken),
      [undefined, "2"],
    );
  });

  it("keeps a failed module's register untouched and refreshes the rest", async () => {
    const fixture = await setupFixture();
    await writeFile(fixture.registers.MH2100, seededRegister);
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );
    const provider = await readProvider(fixture);
    provider.taskReadFailures = ["first-list"];
    await writeProvider(fixture, provider);

    const jsonResult = await runTasksRefresh(fixture, "--json");
    const humanResult = await runTasksRefresh(fixture);

    assert.equal(jsonResult.exitCode, 2, JSON.stringify(jsonResult));
    const report = JSON.parse(jsonResult.stdout);
    assert.equal(report.outcome, "partially-refreshed");
    assert.equal(report.modules[0].freshness, "stale");
    assert.equal(report.modules[0].listId, "first-list");
    assert.equal(report.modules[0].failure.code, "operational-failure");
    assert.deepEqual(report.modules[0].changes, {
      added: 0,
      updated: 0,
      cancelled: 0,
    });
    assert.equal(report.modules[1].freshness, "fresh");
    assert.equal(
      await readFile(fixture.registers.MH2100, "utf8"),
      seededRegister,
    );
    assert.match(humanResult.stdout, /^Tasks refresh: partially-refreshed$/mu);
    assert.match(
      humanResult.stdout,
      /^MH2100 \(Y2S1\): 4 tasks; 4 open, 0 completed, 0 cancelled, 1 unpushed; stale; 0 added, 0 updated, 0 newly cancelled; operational-failure: .+$/mu,
    );
    assert.match(
      humanResult.stdout,
      /^MH2101 \(Y2S1\): 1 task; 1 open, 0 completed, 0 cancelled, 0 unpushed; fresh; 0 added, 0 updated, 0 newly cancelled$/mu,
    );
  });

  it("reports a module with no register as stale rather than inventing one", async () => {
    const fixture = await setupFixture();
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const result = await runTasksRefresh(fixture, "--json");

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partially-refreshed");
    assert.equal(report.modules[0].freshness, "stale");
    assert.equal(report.modules[0].listId, null);
    assert.equal(report.modules[0].failure.code, "missing-target");
    assert.equal(
      await readRegisterOrUndefined(fixture.registers.MH2100),
      undefined,
    );
  });

  it("reports a seeded register as awaiting provisioning rather than malformed", async () => {
    const fixture = await setupFixture();
    const seeded = seededTaskRegister;
    await writeFile(fixture.registers.MH2100, seeded);
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const result = await runTasksRefresh(fixture, "--json");

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.modules[0].freshness, "stale");
    assert.equal(report.modules[0].listId, null);
    assert.equal(report.modules[0].failure.code, "missing-target");
    assert.match(
      report.modules[0].failure.message,
      /names no task list yet; run tasks provision first/u,
    );
    assert.equal(await readFile(fixture.registers.MH2100, "utf8"), seeded);

    await writeFile(fixture.registers.MH2100, '{"list_id":"","tasks":[]}\n');
    const emptied = await runTasksRefresh(fixture, "--json");

    assert.match(
      JSON.parse(emptied.stdout).modules[0].failure.message,
      /Task register/u,
    );
  });

  it("refreshes one named module without touching the rest of the cohort", async () => {
    const fixture = await setupFixture();
    await writeFile(
      fixture.registers.MH2100,
      '{"list_id":"first-list","tasks":[]}\n',
    );
    await writeFile(
      fixture.registers.MH2101,
      '{"list_id":"second-list","tasks":[]}\n',
    );

    const result = await runTasksRefresh(
      fixture,
      "--semester",
      "Y2S1",
      "--module",
      "MH2101",
      "--json",
    );

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.deepEqual(
      report.modules.map(({ module }: { module: string }) => module),
      ["MH2101"],
    );
    assert.equal(
      await readFile(fixture.registers.MH2100, "utf8"),
      '{"list_id":"first-list","tasks":[]}\n',
    );
  });

  it("refuses a register carrying a time on a do-date", async () => {
    const fixture = await setupFixture();
    const original = { ...seededRows[0], do_date: "2026-08-21" };
    await writeFile(
      fixture.registers.MH2100,
      JSON.stringify({ list_id: "first-list", tasks: [original] }),
    );
    await writeFile(
      fixture.registers.MH2101,
      JSON.stringify({ list_id: "second-list", tasks: [] }),
    );
    const healthy = await runTasksRefresh(fixture, "--json");
    assert.equal(healthy.exitCode, 0, JSON.stringify(healthy));
    const invalid = JSON.stringify({
      list_id: "first-list",
      tasks: [{ ...original, do_date: "2026-08-21T09:00:00+08:00" }],
    });
    await writeFile(fixture.registers.MH2100, invalid);

    const result = await runTasksRefresh(fixture, "--json");
    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.modules[0].freshness, "stale");
    assert.match(
      report.modules[0].failure.message,
      /do_date .* carries a time of day/u,
    );
    assert.equal(await readFile(fixture.registers.MH2100, "utf8"), invalid);
  });
});

interface TasksFixture {
  configPath: string;
  providerPath: string;
  readCredential: string;
  registers: Record<"MH2100" | "MH2101", string>;
}

async function setupFixture(): Promise<TasksFixture> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-tasks-refresh-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const semesterRoot = join(driveMount, "Semesters", "Y2S1");
  await Promise.all([
    mkdir(join(semesterRoot, "MH2100", "00 Module Admin"), { recursive: true }),
    mkdir(join(semesterRoot, "MH2101", "00 Module Admin"), { recursive: true }),
    mkdir(stateRoot, { mode: 0o700 }),
  ]);
  await Promise.all(
    ["MH2100", "MH2101"].map((code) =>
      writeTaskModuleDefinition(join(semesterRoot, code), code),
    ),
  );
  const configPath = join(root, "academic-os.config.json");
  const readCredential = join(root, "tasks-read.credentials.json");
  await writeFile(
    configPath,
    `${JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: {
          root: join("Semesters", "Y2S1"),
          status: "active",
          modules: ["MH2100", "MH2101"],
        },
      },
      tasks: {
        credentials: {
          scheduledRead: readCredential,
          interactiveWrite: join(root, "tasks-write.credentials.json"),
        },
      },
    })}\n`,
  );
  const providerPath = join(root, "provider.json");
  await writeFile(
    providerPath,
    `${JSON.stringify({
      lists: [
        { id: "first-list", title: "MH2100" },
        { id: "second-list", title: "MH2101" },
      ],
      tasks: {
        "first-list": [
          {
            id: "ticked",
            title: "Read chapter after the lecture",
            due: "2026-08-24T00:00:00.000Z",
            status: "completed",
            notes: "Deadline Friday",
          },
          { id: "removed", title: "Print the notes", deleted: true },
          {
            id: "added-on-the-phone",
            title: "Buy the textbook",
            due: "2026-08-30T00:00:00.000Z",
            status: "needsAction",
          },
        ],
        "second-list": [
          { id: "second-task", title: "Plan the week", status: "needsAction" },
        ],
      },
    })}\n`,
  );
  return {
    configPath,
    providerPath,
    readCredential,
    registers: {
      MH2100: join(semesterRoot, "MH2100", taskRegisterPath),
      MH2101: join(semesterRoot, "MH2101", taskRegisterPath),
    },
  };
}

async function runTasksRefresh(fixture: TasksFixture, ...arguments_: string[]) {
  return await runCliWithEnvironment(
    {
      ACADEMIC_OS_FAKE_TASKS_STATE: fixture.providerPath,
      NODE_OPTIONS: `--import=${fakeTasksPreload}`,
    },
    "tasks",
    "refresh",
    "--config",
    fixture.configPath,
    ...arguments_,
  );
}

async function readRegisterOrUndefined(
  path: string,
): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

async function readProvider(fixture: TasksFixture): Promise<{
  tasks: Record<string, Array<{ id: string; [key: string]: unknown }>>;
  taskPageSizes?: Record<string, number>;
  taskReadFailures?: string[];
  requests: Array<{
    credential: string;
    method: string;
    params?: Record<string, unknown>;
    scopes: string[];
    url: string;
  }>;
}> {
  return JSON.parse(await readFile(fixture.providerPath, "utf8"));
}

async function writeProvider(
  fixture: TasksFixture,
  provider: unknown,
): Promise<void> {
  await writeFile(fixture.providerPath, `${JSON.stringify(provider)}\n`);
}
