import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import {
  inspectFinishJournal,
  withFinishJournal,
} from "../../src/finish/journal.js";
import type { FinishIntent } from "../../src/finish/request.js";
import type {
  TaskExecutionPlan,
  TaskExecutionResult,
} from "../../src/tasks/task-execution-types.js";

const moduleTarget = { semester: "Term", module: "MOD" };
const projectTarget = { researchProject: "project" };
const authority = "a".repeat(64);
const output = { path: "10 Lectures/01 Record.md", sha256: "d".repeat(64) };
const record = {
  scope: { area: "10 Lectures" as const, units: ["01"] },
  status: "complete" as const,
  covered: "Derive result for 1(a)",
  next: "Practice 1(b)",
  sources: [],
  artifacts: [],
  outstanding: [],
};

function planning(overrides: Partial<FinishIntent> = {}): FinishIntent {
  return {
    action: "plan",
    target: moduleTarget,
    definitionSha256: authority,
    sessionId: "session",
    activityId: "activity",
    date: "2026-11-04",
    kind: "tutorial",
    title: "Exercises 1(a)–(b)",
    evidenceRef: "turn:1",
    ...overrides,
  };
}

function teaching(overrides: Partial<FinishIntent> = {}): FinishIntent {
  return planning({ action: "commit", record, ...overrides });
}

function exactPlan(
  operation: TaskExecutionPlan["operation"],
  operationId = "operation",
): TaskExecutionPlan {
  return {
    schemaVersion: 1,
    operationId,
    target: { kind: "module", key: "Term/MOD", title: "MOD" },
    listId: "list",
    expectedSnapshot: "b".repeat(64),
    operation,
    policyVersion: "v1",
    ...(operation.name === "create"
      ? { sourceOccurrenceId: "occurrence" }
      : {}),
  };
}

function applied(
  taskId = "task",
  operationId = "operation",
): TaskExecutionResult {
  return {
    schemaVersion: 1,
    operationId,
    taskId,
    outcome: "applied",
    registerFresh: true,
  };
}

function measured(start: string, end: string): FinishIntent["actual"] {
  return {
    kind: "measured",
    intervals: [
      {
        start,
        end,
        timezone: "Asia/Singapore",
        evidence: { source: "timer", ref: "clock:1" },
      },
    ],
  };
}

async function root(t: TestContext) {
  const path = await mkdtemp(join(tmpdir(), "finish-journal-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

const ledger = (state: string) =>
  join(state, "finish-journal", "ledger.sqlite");

async function child(t: TestContext, source: string, state: string) {
  const url = new URL("../../src/finish/journal.js", import.meta.url).href;
  const processChild = spawn(
    process.execPath,
    ["--input-type=module", "--eval", source, state, url],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  t.after(() => {
    processChild.kill();
  });
  const exited = once(processChild, "exit");
  let stderr = "";
  processChild.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
  });
  const ready = Promise.race([
    once(processChild.stdout, "data").then(([chunk]) =>
      chunk.toString().trim(),
    ),
    exited.then(() => {
      throw new Error(stderr || "Finish journal child exited before ready.");
    }),
  ]);
  return { processChild, ready, exited };
}

test("inspection of an uninitialized journal performs no filesystem writes", async (t) => {
  const state = await root(t);
  for (const location of [undefined, state]) {
    const inspected = await inspectFinishJournal(location, moduleTarget);
    assert.deepEqual(inspected.recent, []);
    assert.equal(inspected.recentCount, 0);
    assert.equal(inspected.globalEffort.unknownCount, 0);
  }
  assert.deepEqual(await readdir(state), []);
  await assert.rejects(
    withFinishJournal(".", async () => assert.fail("unexpected open")),
    /absolute and canonical/u,
  );
});

test("record and exact planned Task survive lost replies across new connections", async (t) => {
  const state = await root(t);
  const input = teaching({
    task: { name: "complete", listId: "list", taskId: "task" },
  });
  const taskPlan = exactPlan({ name: "complete", taskId: "task" });
  const prepared = await withFinishJournal(state, async (journal) => {
    const receipt = journal.prepare(input);
    assert.equal(receipt.phase, "prepared");
    assert.throws(() => journal.done(receipt), /record is verified/u);
    assert.throws(() => journal.bindTask(receipt, taskPlan), /out of order/u);
    return receipt;
  });
  await assert.rejects(
    withFinishJournal(state, async (journal) => {
      const replay = journal.prepare(input);
      assert.deepEqual(replay, prepared);
      assert.throws(
        () => journal.prepare({ ...input, title: "Different work" }),
        /correction conflicts/u,
      );
      assert.throws(
        () => journal.prepare({ ...input, activityId: "different" }),
        /evidence reference/u,
      );
      const recorded = journal.recorded(replay, output);
      assert.throws(
        () => journal.recorded(recorded, { ...output, path: "another.md" }),
        /record conflicts/u,
      );
      assert.throws(
        () => journal.bindTask(recorded, { ...taskPlan, listId: "alias" }),
        /target conflicts/u,
      );
      assert.throws(
        () =>
          journal.bindTask(recorded, {
            ...taskPlan,
            target: { ...taskPlan.target, key: "Term/OTHER" },
          }),
        /target conflicts/u,
      );
      assert.throws(
        () =>
          journal.bindTask(
            recorded,
            exactPlan({ name: "complete", taskId: "other" }),
          ),
        /operation conflicts/u,
      );
      const planned = journal.bindTask(recorded, taskPlan);
      assert.deepEqual(journal.bindTask(planned, taskPlan), planned);
      assert.throws(
        () =>
          journal.bindTask(planned, {
            ...taskPlan,
            expectedSnapshot: "c".repeat(64),
          }),
        /exact persisted plan/u,
      );
      throw new Error("lost response");
    }),
    /lost response/u,
  );
  const pending = await inspectFinishJournal(
    state,
    moduleTarget,
    "new-session",
  );
  assert.equal(pending.recentCount, 0);
  assert.equal(pending.pendingCount, 1);
  assert.equal(pending.pending[0]?.phase, "planned");
  assert.equal(
    pending.pending[0]?.taskPlan?.expectedSnapshot,
    taskPlan.expectedSnapshot,
  );
  const done = await withFinishJournal(state, async (journal) => {
    const resumed = journal.prepare(input);
    assert.equal(resumed.phase, "planned");
    assert.throws(
      () => journal.done(resumed, applied("other")),
      /exact persisted Task/u,
    );
    assert.throws(
      () => journal.done(resumed, applied("task", "unrelated")),
      /exact persisted Task/u,
    );
    assert.throws(
      () => journal.done(resumed, { ...applied(), registerFresh: false }),
      /true/u,
    );
    return journal.done(resumed, applied());
  });
  assert.equal(done.phase, "done");
  await withFinishJournal(state, async (journal) => {
    assert.deepEqual(journal.prepare(input), done);
    assert.deepEqual(journal.done(done), done);
    assert.throws(
      () => journal.done(done, applied("other")),
      /exact persisted receipt/u,
    );
  });
  const inspected = await inspectFinishJournal(state, moduleTarget);
  assert.equal(inspected.pendingCount, 1);
  assert.equal(inspected.effort.unknownCount, 1);
});

test("correction replaces settled effort, inherits the create receipt and refuses stale authority", async (t) => {
  const state = await root(t);
  const task = {
    name: "create" as const,
    sourceOccurrenceId: "occurrence",
    title: "Read Unit 1",
    listId: "list",
    doDate: "2026-11-05",
  };
  const input = planning({
    task,
    plan: {
      kind: "minutes",
      basis: "override",
      date: "2026-11-05",
      minutes: 50,
    },
  });
  const first = await withFinishJournal(state, async (journal) => {
    const plan = exactPlan({
      name: "create",
      title: task.title,
      doDate: task.doDate,
    });
    const prepared = journal.prepare(input);
    assert.throws(
      () => journal.done(prepared, applied()),
      /exact persisted Task/u,
    );
    return journal.done(journal.bindTask(prepared, plan), applied());
  });
  const changed = planning({
    task,
    supersedes: first.digest,
    title: "Correct the scope",
    evidenceRef: "turn:2",
  });
  const second = await withFinishJournal(state, async (journal) => {
    assert.throws(
      () =>
        journal.prepare(
          teaching({
            supersedes: first.digest,
            record: {
              ...record,
              status: "partial",
              openTask: { listId: "list", taskId: "another-task" },
            },
          }),
        ),
      /correction conflicts/u,
    );
    assert.throws(
      () => journal.prepare({ ...changed, definitionSha256: "c".repeat(64) }),
      /authority/u,
    );
    assert.throws(
      () =>
        journal.prepare({
          ...changed,
          task: { ...task, sourceOccurrenceId: "different" },
        }),
      /substitute/u,
    );
    const next = journal.prepare(changed);
    assert.deepEqual(next.plan, first.plan);
    assert.deepEqual(next.taskResult, first.taskResult);
    assert.deepEqual(next.taskLink, { listId: "list", taskId: "task" });
    assert.throws(() => journal.done(first), /stale/u);
    assert.throws(() => journal.prepare(input), /correction conflicts/u);
    return journal.done(next);
  });
  const actual = measured("2026-11-05T09:00+08:00", "2026-11-05T09:40+08:00");
  assert.ok(actual);
  const commit = teaching({
    supersedes: second.digest,
    task: { name: "complete", listId: "list", taskId: "task" },
    actual,
  });
  const third = await withFinishJournal(state, async (journal) => {
    const entry = journal.prepare(commit);
    assert.equal(entry.taskResult, undefined);
    const recorded = journal.recorded(entry, output);
    assert.throws(
      () =>
        journal.bindTask(
          recorded,
          exactPlan({ name: "complete", taskId: "task" }),
        ),
      /operation ID already binds/u,
    );
    const bound = journal.bindTask(
      recorded,
      exactPlan({ name: "complete", taskId: "task" }, "complete"),
    );
    return journal.done(bound, applied("task", "complete"));
  });
  await withFinishJournal(state, async (journal) => {
    const { task: _task, ...recordOnly } = commit;
    assert.throws(
      () =>
        journal.prepare({
          ...recordOnly,
          supersedes: third.digest,
          record: {
            ...record,
            status: "partial",
            openTask: { listId: "list", taskId: "task" },
          },
        }),
      /correction conflicts/u,
    );
    const shorter = measured(
      "2026-11-05T09:00+08:00",
      "2026-11-05T09:30+08:00",
    );
    assert.ok(shorter);
    const entry = journal.prepare({
      ...recordOnly,
      supersedes: third.digest,
      actual: shorter,
    });
    assert.deepEqual(entry.previousRecord, output);
    assert.deepEqual(entry.taskResult, third.taskResult);
    assert.equal(journal.inspect(moduleTarget).effort.measuredMinutes, 40);
    assert.throws(() => journal.done(entry), /record is verified/u);
    const replacement = journal.recorded(entry, {
      ...output,
      path: "10 Lectures/02 Record.md",
    });
    journal.done(replacement);
  });
  const final = await inspectFinishJournal(state, moduleTarget);
  assert.equal(final.recent[0]?.revision, 4);
  assert.equal(final.effort.measuredMinutes, 30);
  assert.equal(final.effort.plannedMinutes, 50);
});

test("retains separate splits, reconciles cross-target overlap and pays each linked plan once", async (t) => {
  const state = await root(t);
  const task = { name: "track" as const, listId: "list", taskId: "task" };
  const first = measured("2026-11-05T09:00+08:00", "2026-11-05T09:40+08:00");
  const second = measured("2026-11-05T09:40+08:00", "2026-11-05T10:00+08:00");
  const overlapping = measured(
    "2026-11-05T09:30+08:00",
    "2026-11-05T09:40+08:00",
  );
  assert.ok(first && second && overlapping);
  await withFinishJournal(state, async (journal) => {
    const initial = journal.prepare(
      planning({
        task,
        plan: {
          kind: "minutes",
          basis: "override",
          date: "2026-11-05",
          minutes: 50,
        },
      }),
    );
    assert.throws(
      () =>
        journal.bindTask(
          initial,
          exactPlan({ name: "complete", taskId: "task" }),
        ),
      /target conflicts/u,
    );
    journal.done(initial, applied("task", "track:plan"));
    const splitOne = journal.prepare(
      planning({
        action: "commit",
        sessionId: "first",
        evidenceRef: "turn:first",
        task,
        actual: first,
      }),
    );
    assert.deepEqual(splitOne.plan, initial.plan);
    journal.done(splitOne, applied("task", "track:first"));
    const splitTwo = journal.prepare(
      planning({
        action: "commit",
        sessionId: "second",
        evidenceRef: "turn:second",
        task,
        actual: second,
        plan: {
          kind: "minutes",
          basis: "override",
          date: "2026-11-05",
          minutes: 70,
        },
      }),
    );
    journal.done(splitTwo, applied("task", "track:second"));
    assert.equal(journal.inspect(moduleTarget).effort.measuredMinutes, 60);
    const other = journal.prepare(
      planning({
        action: "commit",
        target: projectTarget,
        evidenceRef: "turn:other",
        actual: overlapping,
        task: { ...task, listId: "other" },
      }),
    );
    journal.done(other, applied("task", "track:other"));
  });
  const module = await inspectFinishJournal(state, moduleTarget);
  const research = await inspectFinishJournal(state, projectTarget);
  assert.equal(module.effort.plannedMinutes, 70);
  assert.equal(module.effort.measuredMinutes, 20);
  assert.equal(research.effort.measuredMinutes, 0);
  assert.equal(module.globalEffort.measuredMinutes, 20);
  assert.equal(module.globalEffortDetails.ambiguities, 2);
  assert.equal(module.globalEffort.unknownCount, 0);
});

test("history chooses comparable settled work and inspection reports truncated pending counts", async (t) => {
  const state = await root(t);
  await withFinishJournal(state, async (journal) => {
    for (const [index, minutes] of [26, 15, 20].entries()) {
      const date = `2026-11-0${index + 1}`;
      const receipt = journal.prepare(
        teaching({
          activityId: `prior:${index}`,
          evidenceRef: `prior:${index}`,
          date,
          actual: {
            kind: "reported",
            ownerTurn: `prior:${index}`,
            date,
            minutes,
            timezone: "Asia/Singapore",
          },
        }),
      );
      journal.done(journal.recorded(receipt, output));
    }
    for (let index = 0; index < 10; index++) {
      const receipt = journal.prepare(
        planning({
          sessionId: "next",
          activityId: `new:${index}`,
          evidenceRef: `new:${index}`,
        }),
      );
      assert.deepEqual(receipt.plan, {
        kind: "minutes",
        date: "2026-11-04",
        basis: "history",
        minutes: 20,
      });
    }
  });
  const first = await inspectFinishJournal(state, moduleTarget, "session");
  assert.equal(first.recentCount, 3);
  assert.equal(first.pendingCount, 10);
  assert.equal(first.pending.length, 8);
  assert.equal(first.pending[0]?.intent.activityId, "new:9");
  const rest = await inspectFinishJournal(state, moduleTarget, "next", {
    recentOffset: 8,
    pendingOffset: 8,
  });
  assert.equal(rest.recentCount, 10);
  assert.deepEqual(
    rest.recent.map(({ intent }) => intent.activityId),
    ["new:1", "new:0"],
  );
  assert.equal(rest.pending.length, 2);
});

test("holds the normal SQLite ownership boundary across processes and resumes after a killed owner", async (t) => {
  const state = await root(t);
  const input = planning();
  const { processChild, ready, exited } = await child(
    t,
    `
    process.umask(0);
    const [{ withFinishJournal }, { once }] = await Promise.all([import(process.argv[2]), import("node:events")]);
    await withFinishJournal(process.argv[1], async journal => {
      journal.prepare(${JSON.stringify(input)});
      process.stdout.write("prepared\\n");
      await once(process.stdin, "data");
    });
  `,
    state,
  );
  assert.equal(await ready, "prepared");
  assert.equal(
    (await lstat(join(state, "finish-journal"))).mode & 0o777,
    0o700,
  );
  assert.equal((await lstat(ledger(state))).mode & 0o777, 0o600);
  await assert.rejects(
    withFinishJournal(state, async () =>
      assert.fail("unexpected concurrent ownership"),
    ),
    /Another invocation owns/u,
  );
  processChild.kill("SIGKILL");
  assert.deepEqual(await exited, [null, "SIGKILL"]);
  const pending = await inspectFinishJournal(state, moduleTarget);
  assert.equal(pending.pendingCount, 1);
  assert.equal(pending.pending[0]?.phase, "prepared");
  await withFinishJournal(state, async (journal) => {
    assert.equal(journal.done(journal.prepare(input)).phase, "done");
  });
});

test("rejects hostile database files and sidecars without changing the originals", async (t) => {
  const state = await root(t);
  await withFinishJournal(state, async (journal) =>
    journal.prepare(planning()),
  );
  const path = ledger(state);
  const before = await readFile(path);
  const sidecar = `${path}-journal`;
  await symlink(path, sidecar);
  await assert.rejects(
    inspectFinishJournal(state, moduleTarget),
    /ordinary private files/u,
  );
  await rm(sidecar);
  await link(path, join(state, "extra-link"));
  await assert.rejects(
    inspectFinishJournal(state, moduleTarget),
    /ordinary private files/u,
  );
  await rm(join(state, "extra-link"));
  await writeFile(`${path}-wal`, "alternate mode", { mode: 0o600 });
  await assert.rejects(
    withFinishJournal(state, async () => assert.fail("unexpected open")),
    /Unexpected file/u,
  );
  await rm(`${path}-wal`);
  assert.deepEqual(await readFile(path), before);
  await writeFile(path, "not a database");
  await assert.rejects(
    withFinishJournal(state, async () => assert.fail("unexpected open")),
    /database|corrupt/u,
  );
  assert.equal(await readFile(path, "utf8"), "not a database");
});

test("independently committed text survives real hot rollback recovery", async (t) => {
  const state = await root(t);
  await withFinishJournal(state, async (journal) => {
    for (let index = 0; index < 12; index++) {
      journal.prepare(
        planning({
          activityId: `activity:${index}`,
          evidenceRef: `turn:${index}`,
          title: "Read section ".repeat(30).trimEnd(),
        }),
      );
    }
  });
  const path = ledger(state);
  const committed = await readFile(path);
  const { processChild, ready, exited } = await child(
    t,
    `
    const { DatabaseSync } = await import("node:sqlite");
    const { join } = await import("node:path");
    const { once } = await import("node:events");
    const connection = new DatabaseSync(join(process.argv[1], "finish-journal", "ledger.sqlite"));
    connection.exec("PRAGMA cache_size=1; PRAGMA cache_spill=1; PRAGMA synchronous=FULL; BEGIN IMMEDIATE; UPDATE revisions SET current=0");
    process.stdout.write("spilled\\n");
    await once(process.stdin, "data");
  `,
    state,
  );
  assert.equal(await ready, "spilled");
  assert.notDeepEqual(await readFile(path), committed);
  assert.equal((await lstat(`${path}-journal`)).mode & 0o777, 0o600);
  processChild.kill("SIGKILL");
  assert.deepEqual(await exited, [null, "SIGKILL"]);
  const recovered = await inspectFinishJournal(state, moduleTarget);
  assert.equal(recovered.pendingCount, 12);
  assert.deepEqual(await readFile(path), committed);
  await assert.rejects(lstat(`${path}-journal`), { code: "ENOENT" });
});

test("a missing published ledger and an incompatible staging database fail closed", async (t) => {
  const state = await root(t);
  const interrupted = join(state, "finish-journal.initializing");
  await mkdir(interrupted, { mode: 0o700 });
  const stagedLedger = join(interrupted, "ledger.sqlite");
  await writeFile(stagedLedger, "preserve incompatible data", { mode: 0o600 });
  await assert.rejects(
    withFinishJournal(state, async () => assert.fail("unexpected open")),
    /database|corrupt/u,
  );
  assert.equal(
    await readFile(stagedLedger, "utf8"),
    "preserve incompatible data",
  );
  await rm(stagedLedger);
  await withFinishJournal(state, async (journal) =>
    journal.prepare(planning()),
  );
  const original = `${ledger(state)}.saved`;
  await rename(ledger(state), original);
  await assert.rejects(
    inspectFinishJournal(state, moduleTarget),
    /Unexpected file/u,
  );
  const external = join(state, "retained-ledger");
  await rename(original, external);
  await assert.rejects(
    withFinishJournal(state, async () =>
      assert.fail("unexpected reinitialization"),
    ),
    /missing its ledger/u,
  );
  assert.ok((await lstat(external)).size > 0);
});

test("elapsed local history qualifies before UTC midnight and future intervals stay excluded", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-27T01:40+08:00"));
  const state = await root(t);
  await withFinishJournal(state, async (journal) => {
    const samples = [
      ["2026-12-25", "23:50", "22:50"],
      ["2026-12-26", "23:50", "22:40"],
      ["2026-12-27", "01:20", "00:00"],
      ["2026-12-27", "09:50", "08:00"],
    ] as const;
    for (const [index, [date, end, start]] of samples.entries()) {
      const receipt = journal.prepare(
        teaching({
          date,
          activityId: `sample:${index}`,
          evidenceRef: `sample:${index}`,
          workload: 3,
          actual: measured(`${date}T${start}+08:00`, `${date}T${end}+08:00`),
        }),
      );
      journal.done(journal.recorded(receipt, output));
    }

    const plan = journal.prepare(
      planning({
        date: "2026-12-28",
        activityId: "next",
        evidenceRef: "next",
        workload: 3,
      }),
    ).plan;
    assert.deepEqual(plan, {
      kind: "minutes",
      date: "2026-12-28",
      basis: "history",
      minutes: 70,
    });
  });
});
