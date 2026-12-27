import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";

import { readConfiguredTaskPlan } from "../../src/tasks/configured-task-executor.js";
import { createDirectTaskOperation } from "../../src/tasks/direct-task-operation.js";
import { createFileTaskRecoveryStore } from "../../src/tasks/file-task-recovery-store.js";
import { refreshTaskTarget } from "../../src/tasks/refresh-task-registers.js";
import { executeTaskPlan } from "../../src/tasks/task-execution.js";
import {
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
  taskExecutionSnapshot,
} from "../../src/tasks/task-execution-plan.js";
import type {
  TaskExecutionChecks,
  TaskExecutionPlan,
  TaskOperationJournal,
} from "../../src/tasks/task-execution-types.js";
import { createFileTaskOperationJournal } from "../../src/tasks/task-operation-journal-file.js";
import type {
  LiveTask,
  TaskOperationWriter,
  TaskRegister,
} from "../../src/tasks/types.js";

async function fixture(t: TestContext) {
  const stateRoot = await mkdtemp(
    join(tmpdir(), "academic-os-task-execution-"),
  );
  t.after(() => rm(stateRoot, { recursive: true, force: true }));
  let register: TaskRegister = { listId: "fixture-list", tasks: [] };
  const live: LiveTask[] = [];
  let creates = 0,
    patches = 0,
    deletes = 0;
  let rejectReadback = false,
    rejectLocalWrite = false,
    loseCreateResponse = false;
  const target = {
    identity: {
      kind: "module" as const,
      key: "fixture/module",
      title: "Fixture",
    },
    registerStore: {
      read: async () => structuredClone(register),
      write: async (value: TaskRegister) => {
        if (rejectLocalWrite) throw new Error("synthetic local conflict");
        register = structuredClone(value);
      },
    },
  };
  const writer: TaskOperationWriter = {
    createTask: async ({ task }) => {
      creates++;
      const id = `created-${creates}`;
      live.push({ id, ...task });
      if (loseCreateResponse) throw new Error("synthetic lost response");
      return { id };
    },
    patchTask: async ({ taskId, patch }) => {
      patches++;
      const task = live.find((item) => item.id === taskId);
      assert.ok(task);
      Object.assign(task, patch);
    },
    deleteTask: async ({ taskId }) => {
      deletes++;
      live.splice(
        live.findIndex((task) => task.id === taskId),
        1,
      );
    },
    readTask: async ({ taskId }) => {
      if (rejectReadback) throw new Error("synthetic readback failure");
      return structuredClone(live.find((task) => task.id === taskId));
    },
  };
  const reader = { listTasks: async () => structuredClone(live) };
  const journal = createFileTaskOperationJournal(stateRoot);
  const plan: TaskExecutionPlan = {
    schemaVersion: 1,
    operationId: "fixture-operation",
    target: target.identity,
    listId: "fixture-list",
    expectedSnapshot: taskExecutionSnapshot(live),
    operation: {
      name: "create",
      title: "Fixture task",
      provenance: { source: "fixture-source" },
    },
    sourceOccurrenceId: "fixture-source/occurrence-1",
    policyVersion: "fixture-policy-v1",
  };
  return {
    target,
    writer,
    reader,
    journal,
    plan,
    stateRoot,
    live,
    run: (extra: Partial<Parameters<typeof executeTaskPlan>[0]> = {}) =>
      executeTaskPlan({ target, writer, reader, journal, plan, ...extra }),
    counts: () => ({ creates, patches, deletes }),
    register: () => register,
    setRegister: (value: TaskRegister) => {
      register = value;
    },
    failReadback: (value: boolean) => {
      rejectReadback = value;
    },
    failLocalWrite: (value: boolean) => {
      rejectLocalWrite = value;
    },
    loseResponse: () => {
      loseCreateResponse = true;
    },
  };
}

it("applies once and replays the same operation without another provider mutation", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.run()).outcome, "applied");
  assert.equal((await f.run()).outcome, "applied");
  assert.deepEqual(f.counts(), { creates: 1, patches: 0, deletes: 0 });
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
});

it("reconciles an exact direct cancel after lost reply and scheduled refresh", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.run()).outcome, "applied");
  const writer = {
    ...f.writer,
    deleteTask: async (request: Parameters<typeof f.writer.deleteTask>[0]) => {
      await f.writer.deleteTask(request);
      throw new Error("Synthetic lost reply.");
    },
  };
  const apply = createDirectTaskOperation({
    reader: f.reader,
    readPlan: (operationId) => readConfiguredTaskPlan(f.stateRoot, operationId),
    applyPlan: (plan) => f.run({ plan, writer }),
  });
  const request = {
    target: f.target,
    operation: { name: "cancel" as const, taskId: "created-1" },
    options: { operationId: "cancel-one" },
  };
  assert.equal((await apply(request)).outcome, "uncertain");
  assert.equal(
    (await refreshTaskTarget(f.target, f.reader)).freshness,
    "fresh",
  );
  assert.equal(f.register().tasks[0]?.status, "cancelled");
  assert.equal((await apply(request)).outcome, "applied");
  assert.equal((await apply(request)).outcome, "applied");
  assert.equal(
    (await apply({ ...request, options: { operationId: "other" } })).code,
    "task-cancelled",
  );
  assert.equal(f.counts().deletes, 1);
});

it("reconciliation-only execution refuses a fresh provider send", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (await f.run({ reconcileOnly: true })).code,
    "task-operation-unconfirmed",
  );
  assert.deepEqual(f.counts(), { creates: 0, patches: 0, deletes: 0 });
});

it("recovers known create identity and provenance after failed verification across a new journal instance", async (t) => {
  const f = await fixture(t);
  f.failReadback(true);
  const first = await f.run();
  assert.equal(first.outcome, "uncertain");
  assert.equal(first.taskId, "created-1");
  assert.deepEqual(f.register().tasks, []);
  f.failReadback(false);
  const recovered = await f.run({
    journal: createFileTaskOperationJournal(f.stateRoot),
  });
  assert.equal(recovered.outcome, "applied");
  assert.equal(f.counts().creates, 1);
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
});

it("never retries a create whose accepted response lost its identity", async (t) => {
  const f = await fixture(t);
  f.loseResponse();
  assert.equal((await f.run()).outcome, "uncertain");
  const retry = await f.run({
    journal: createFileTaskOperationJournal(f.stateRoot),
  });
  assert.equal(retry.outcome, "uncertain");
  assert.equal(retry.taskId, null);
  assert.equal(f.counts().creates, 1);
});

it("repairs local provenance after a verified remote create and local failure without another create", async (t) => {
  const f = await fixture(t);
  f.failLocalWrite(true);
  const first = await f.run();
  assert.equal(first.outcome, "uncertain");
  assert.equal(first.registerFresh, false);
  f.failLocalWrite(false);
  assert.equal((await f.run()).outcome, "applied");
  assert.equal(f.counts().creates, 1);
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
});

it("rejects reuse of an operation ID with different exact content", async (t) => {
  const f = await fixture(t);
  await f.run();
  const changed = {
    ...f.plan,
    operation: { name: "create" as const, title: "Different" },
  };
  assert.equal((await f.run({ plan: changed })).outcome, "conflict");
  assert.equal(f.counts().creates, 1);
});

it("refuses stale provider snapshots before any write", async (t) => {
  const f = await fixture(t);
  f.live.push({
    id: "manual-addition",
    title: "Manually placed",
    due: "2026-10-28T00:00:00Z",
  });
  assert.equal((await f.run()).outcome, "conflict");
  assert.equal(f.counts().creates, 0);
});

it("includes provider updated and etag changes in the expected snapshot", () => {
  const old = [
    { id: "same", title: "Same", updated: "2026-10-27T00:00:00Z", etag: "v1" },
  ];
  assert.ok(old[0]);
  assert.notEqual(
    taskExecutionSnapshot(old),
    taskExecutionSnapshot([{ ...old[0], etag: "v2" }]),
  );
  assert.notEqual(
    taskExecutionSnapshot(old),
    taskExecutionSnapshot([{ ...old[0], updated: "2026-10-28T00:00:00Z" }]),
  );
  assert.equal(
    taskExecutionSnapshot([{ id: "b" }, { id: "a" }]),
    taskExecutionSnapshot([{ id: "a" }, { id: "b" }]),
  );
  assert.throws(() => taskExecutionSnapshot([{ id: "a" }, { id: "a" }]));
});

it("refuses target/list mismatches and completed-task edits", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (await f.run({ plan: { ...f.plan, listId: "another-list" } })).outcome,
    "conflict",
  );
  assert.equal(
    (
      await f.run({
        plan: {
          ...f.plan,
          target: { ...f.plan.target, key: "another-target" },
        },
      })
    ).outcome,
    "conflict",
  );
  f.live.push({ id: "done", title: "Done", status: "completed" });
  f.setRegister({
    listId: "fixture-list",
    tasks: [{ taskId: "done", title: "Done", status: "completed" }],
  });
  const edit: TaskExecutionPlan = {
    ...f.plan,
    operation: { name: "change", taskId: "done", title: "Overwritten" },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  assert.equal((await f.run({ plan: edit })).outcome, "conflict");
  assert.deepEqual(f.counts(), { creates: 0, patches: 0, deletes: 0 });
});

it("refuses lifecycle conflicts without silently changing the plan", async (t) => {
  const f = await fixture(t);
  const result = await f.run({
    checks: { beforeWrite: async () => "owner-dismissed" },
  });
  assert.equal(result.outcome, "conflict");
  assert.equal(result.code, "owner-dismissed");
  assert.equal(f.counts().creates, 0);
});

it("holds one exclusive list owner across preflight, provider mutation, and recording", async (t) => {
  const f = await fixture(t);
  let entered!: () => void, release!: () => void;
  const entering = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = f.run({
    writer: {
      ...f.writer,
      createTask: async (input) => {
        entered();
        await blocked;
        return f.writer.createTask(input);
      },
    },
  });
  try {
    await Promise.race([entering, first]);
    const second = await f.run({
      plan: { ...f.plan, operationId: "other-operation" },
      journal: createFileTaskOperationJournal(f.stateRoot),
    });
    assert.equal(second.outcome, "conflict");
    assert.equal(second.code, "owner-busy");
  } finally {
    release();
    await first;
  }
  assert.equal((await first).outcome, "applied");
  assert.equal(f.counts().creates, 1);
});

it("fails closed on malformed plans, description writes, missing create occurrence IDs, and unknown fields", async (t) => {
  const f = await fixture(t);
  for (const invalid of [
    { ...f.plan, ignored: true },
    { ...f.plan, operation: { ...f.plan.operation, notes: false } },
    { ...f.plan, operation: { ...f.plan.operation, description: "No" } },
    { ...f.plan, sourceOccurrenceId: undefined },
    { ...f.plan, schemaVersion: 2 },
    { ...f.plan, expectedSnapshot: "not-a-digest" },
    { ...f.plan, operation: { name: "create", title: "" } },
  ])
    assert.throws(() => parseTaskExecutionPlan(invalid));
  assert.deepEqual(parseTaskExecutionPlan(f.plan), f.plan);
});

it("refuses a second operation ID for an existing or uncertain source occurrence", async (t) => {
  for (const uncertain of [false, true]) {
    const f = await fixture(t);
    if (uncertain) f.loseResponse();
    await f.run();
    const again = await f.run({
      plan: {
        ...f.plan,
        operationId: "new-operation",
        expectedSnapshot: taskExecutionSnapshot(f.live),
      },
    });
    assert.equal(again.outcome, "conflict");
    assert.equal(again.code, "source-occurrence-reserved");
    assert.equal(f.counts().creates, 1);
  }
});

it("does not claim freshness when the written register fails readback", async (t) => {
  const f = await fixture(t);
  const target = {
    ...f.target,
    registerStore: {
      read: async () => ({ listId: "fixture-list", tasks: [] }),
      write: async () => {},
    },
  };
  const observed = await f.run({ target });
  assert.equal(observed.outcome, "uncertain");
  assert.equal(observed.registerFresh, false);
  assert.equal(observed.code, "local-recording-unverified");
  assert.equal(f.counts().creates, 1);
});

it("retains known remote identity when owner cleanup fails after execution", async (t) => {
  const f = await fixture(t);
  const journal: TaskOperationJournal = {
    withOwner: async (scope, run) => {
      await f.journal.withOwner(scope, run);
      throw new Error("synthetic owner-release failure");
    },
  };
  const observed = await f.run({ journal });
  assert.equal(observed.outcome, "uncertain");
  assert.equal(observed.code, "owner-release-failed");
  assert.equal(observed.taskId, "created-1");
  assert.equal(f.counts().creates, 1);
  assert.equal((await f.run()).outcome, "applied");
  assert.equal(f.counts().creates, 1);
});

for (const name of ["create", "change", "complete", "cancel"] as const) {
  it(`does not finalize ${name} when the final list contradicts verified provider state`, async (t) => {
    const f = await fixture(t);
    if (name !== "create") {
      f.live.push({ id: "existing", title: "Existing", status: "needsAction" });
      f.setRegister({
        listId: "fixture-list",
        tasks: [{ taskId: "existing", title: "Existing", status: "open" }],
      });
    }
    const original = structuredClone(f.live);
    const operation =
      name === "create"
        ? f.plan.operation
        : name === "change"
          ? { name, taskId: "existing", title: "Planned title" }
          : { name, taskId: "existing" };
    const target =
      name === "complete"
        ? {
            ...f.target,
            identity: {
              kind: "research-project" as const,
              key: "research",
              title: "Research",
            },
          }
        : f.target;
    const plan: TaskExecutionPlan = {
      ...f.plan,
      target: target.identity,
      operation,
      expectedSnapshot: taskExecutionSnapshot(f.live),
    };
    let reads = 0,
      finalized = 0;
    const reader = {
      listTasks: async () => {
        if (++reads === 1) return structuredClone(f.live);
        if (name === "create") return [];
        if (name === "cancel") return original;
        return f.live.map((task) =>
          name === "complete"
            ? { ...task, status: "needsAction" as const }
            : { ...task, title: "Manual edit" },
        );
      },
    };
    const checks = {
      afterApplied: async () => {
        finalized++;
      },
    };
    const first = await f.run({ plan, target, reader, checks });
    assert.equal(first.outcome, "uncertain");
    assert.equal(first.code, "final-snapshot-conflict");
    assert.equal(finalized, 0);
    const count = f.counts();
    assert.equal(
      (await f.run({ plan, target, reader, checks })).outcome,
      "uncertain",
    );
    assert.deepEqual(f.counts(), count);
    assert.equal(finalized, 0);
  });
}

it("recovers a journaled create after process death without stealing a stopped owner or resending", {
  timeout: 20_000,
}, async (t) => {
  const f = await fixture(t);
  const remoteState = join(f.stateRoot, "synthetic-provider.json");
  const executorUrl = new URL(
    "../../src/tasks/task-execution.js",
    import.meta.url,
  ).href;
  const journalUrl = new URL(
    "../../src/tasks/task-operation-journal-file.js",
    import.meta.url,
  ).href;
  const childSource = `
    import { writeFile } from "node:fs/promises";
    import { executeTaskPlan } from ${JSON.stringify(executorUrl)};
    import { createFileTaskOperationJournal } from ${JSON.stringify(journalUrl)};
    process.on("message", () => {});
    const plan = ${JSON.stringify(f.plan)};
    let register = { listId: plan.listId, tasks: [] };
    const target = { identity: plan.target, registerStore: {
      read: async () => structuredClone(register),
      write: async (value) => { register = structuredClone(value); }
    }};
    await executeTaskPlan({
      plan, target, journal: createFileTaskOperationJournal(${JSON.stringify(f.stateRoot)}),
      reader: { listTasks: async () => [] },
      writer: {
        createTask: async ({ task }) => {
          await writeFile(${JSON.stringify(remoteState)}, JSON.stringify({ creates: 1, task: { id: "created-1", ...task } }));
          return { id: "created-1" };
        },
        readTask: async () => { process.send("verification"); return new Promise(() => {}); },
        patchTask: async () => { throw new Error("unexpected patch"); },
        deleteTask: async () => { throw new Error("unexpected delete"); },
      },
    });
  `;
  const child = spawn(
    process.execPath,
    ["--input-type=module", "--eval", childSource],
    { stdio: ["ignore", "pipe", "pipe", "ipc"] },
  );
  const exited = once(child, "exit");
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
  });
  const [message] = await once(child, "message", {
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(message, "verification");
  child.kill("SIGSTOP");
  const busy = await f.run();
  assert.equal(busy.outcome, "conflict");
  assert.equal(busy.code, "owner-busy");
  child.kill("SIGKILL");
  const [, signal] = await exited;
  assert.equal(signal, "SIGKILL");
  const remote = JSON.parse(await readFile(remoteState, "utf8")) as {
    creates: number;
    task: LiveTask;
  };
  f.live.push(remote.task);
  const recovered = await f.run({
    writer: {
      ...f.writer,
      createTask: async () => assert.fail("Recovery must not resend creation."),
    },
  });
  assert.equal(recovered.outcome, "applied");
  assert.equal(recovered.taskId, "created-1");
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
  assert.equal(remote.creates, 1);
  assert.equal(f.counts().creates, 0);
});

it("permits a corrected new operation for a definitively rejected source without replaying the rejected request", async (t) => {
  const f = await fixture(t);
  let rejectedRequests = 0;
  const rejected = await f.run({
    writer: {
      ...f.writer,
      createTask: async () => {
        rejectedRequests++;
        throw { response: { status: 403 } };
      },
    },
  });
  assert.equal(rejected.outcome, "failed");
  assert.equal(rejected.code, "provider-rejected");
  const corrected: TaskExecutionPlan = {
    ...f.plan,
    operationId: "corrected-operation",
    operation: { name: "create", title: "Corrected" },
  };
  assert.equal((await f.run({ plan: corrected })).outcome, "applied");
  assert.equal(rejectedRequests, 1);
  assert.equal(f.counts().creates, 1);
  assert.equal((await f.run()).outcome, "conflict");
  assert.equal(f.counts().creates, 1);
});

it("permits a new operation when prior source intent was prepared but could not persist before-send uncertainty", async (t) => {
  const f = await fixture(t);
  const journal: TaskOperationJournal = {
    withOwner: (scope, run) =>
      f.journal.withOwner(scope, async (session) =>
        run({
          read: session.read,
          write: async (record) => {
            if (record.phase === "uncertain")
              throw new Error("synthetic marker refusal");
            await session.write(record);
          },
        }),
      ),
  };
  const refused = await f.run({ journal });
  assert.equal(refused.outcome, "failed");
  assert.equal(refused.code, "journal-before-send-failed");
  assert.equal(f.counts().creates, 0);
  assert.equal(
    (await f.run({ plan: { ...f.plan, operationId: "replacement-operation" } }))
      .outcome,
    "applied",
  );
  assert.equal(f.counts().creates, 1);
  assert.equal((await f.run()).outcome, "conflict");
});

it("reobserves provider state after a recovery capture before sending an ordinary plan", async (t) => {
  const f = await fixture(t);
  const recovery = createFileTaskRecoveryStore({
    stateRoot: f.stateRoot,
    excludedRoots: [process.cwd()],
  });
  const report = await f.run({
    target: {
      ...f.target,
      recoveryStore: {
        ...recovery,
        capture: async (input) => {
          const snapshot = await recovery.capture(input);
          f.live.push({
            id: "manual-intervening",
            title: "Manual change",
            status: "needsAction",
          });
          return snapshot;
        },
      },
    },
  });
  assert.equal(report.code, "stale-snapshot");
  assert.deepEqual(f.counts(), { creates: 0, patches: 0, deletes: 0 });
  assert.equal((await recovery.list(f.target.identity)).length, 1);
});

for (const phase of [
  "uncertain",
  "unknown-create",
  "verified",
  "applied",
] as const) {
  it(`reconciles ${phase} replay without reauthorizing or resending`, async (t) => {
    const f = await fixture(t);
    if (phase === "uncertain") f.failReadback(true);
    if (phase === "unknown-create") f.loseResponse();
    if (phase === "verified") f.failLocalWrite(true);
    let checksRun = 0;
    const checks = {
      beforeWrite: async () => {
        checksRun++;
        return undefined;
      },
    };
    const first = await f.run({ checks });
    assert.equal(first.outcome, phase === "applied" ? "applied" : "uncertain");
    f.failReadback(false);
    f.failLocalWrite(false);
    const replayChecks = {
      beforeWrite: async () => {
        assert.fail("Replay must not reauthorize an already sent operation.");
      },
    };
    const replay = await f.run({
      checks: replayChecks,
      journal: createFileTaskOperationJournal(f.stateRoot),
    });
    assert.equal(
      replay.outcome,
      phase === "unknown-create" ? "uncertain" : "applied",
    );
    assert.equal(checksRun, 1);
    assert.equal(f.counts().creates, 1);
  });
}

it("isolates a preflight hook from exact execution and journaling", async (t) => {
  const f = await fixture(t);
  const expected = structuredClone(f.plan);
  const sends: Parameters<TaskOperationWriter["createTask"]>[0][] = [];
  const mutate: NonNullable<TaskExecutionChecks["beforeWrite"]> = async ({
    plan,
    live,
    register,
  }) => {
    plan.listId = "callback-list";
    plan.target.key = "callback-target";
    plan.sourceOccurrenceId = "callback-occurrence";
    plan.policyVersion = "callback-policy";
    if (plan.operation.name === "create") {
      plan.operation.title = "Callback task";
      if (plan.operation.provenance !== undefined)
        plan.operation.provenance.source = "callback-source";
    }
    live.push({ id: "callback-live", title: "Callback live task" });
    register.listId = "callback-register";
    register.tasks.push({
      taskId: "callback-local",
      title: "Callback local task",
      status: "open",
    });
    return undefined;
  };
  const report = await f.run({
    checks: { beforeWrite: mutate },
    journal: createFileTaskOperationJournal(f.stateRoot),
    writer: {
      ...f.writer,
      createTask: async (input) => {
        sends.push(structuredClone(input));
        return f.writer.createTask(input);
      },
    },
  });
  assert.equal(report.outcome, "applied");
  assert.deepEqual(sends, [
    { listId: expected.listId, task: { title: "Fixture task" } },
  ]);
  assert.deepEqual(f.plan, expected);
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
  await f.journal.withOwner(
    { operationId: expected.operationId, listId: expected.listId },
    async (session) => {
      const record = await session.read();
      assert.equal(record?.phase, "applied");
      assert.deepEqual(record?.plan, expected);
    },
  );
  assert.equal((await f.run()).outcome, "applied");
  assert.equal(f.counts().creates, 1);
});

it("evidenced Module completion requires a real recovery capture and preserves an observed issuer timestamp", async (t) => {
  const f = await fixture(t);
  const completed = "2026-12-01T02:03:04.000Z";
  f.live.push({ id: "done", title: "Done", status: "completed", completed });
  f.setRegister({
    listId: f.plan.listId,
    tasks: [{ taskId: "done", title: "Done", status: "open" }],
  });
  const plan: TaskExecutionPlan = {
    ...f.plan,
    policyVersion: "evidenced",
    operation: { name: "complete", taskId: "done" },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  assert.equal(
    (await f.run({ plan })).code,
    "module-completion-requires-direct",
  );
  assert.equal(
    (await f.run({ plan, executionMode: "evidenced" })).code,
    "recovery-unavailable",
  );
  const recoveryStore = createFileTaskRecoveryStore({
    stateRoot: f.stateRoot,
    excludedRoots: [process.cwd()],
  });
  const target = { ...f.target, recoveryStore };
  const first = await f.run({ plan, target, executionMode: "evidenced" });
  const retry = await f.run({ plan, target, executionMode: "evidenced" });
  assert.equal(first.outcome, "applied");
  assert.equal(first.code, "already-completed");
  assert.equal(first.completedAt, completed);
  assert.equal(retry.code, "already-completed");
  assert.equal(retry.completedAt, completed);
  assert.equal(retry.register?.providerSnapshot, taskExecutionSnapshot(f.live));
  assert.equal(f.register().tasks[0]?.status, "completed");
  assert.equal(f.counts().patches, 0);
  assert.deepEqual(
    await readConfiguredTaskPlan(f.stateRoot, plan.operationId),
    plan,
  );
});

it("rejects a malformed completed preimage before making any observation claim", async (t) => {
  const f = await fixture(t);
  f.live.push({ id: "done", title: "Done", status: "completed" });
  f.setRegister({
    listId: f.plan.listId,
    tasks: [{ taskId: "done", title: "Done", status: "open" }],
  });
  const target = {
    ...f.target,
    identity: { ...f.target.identity, kind: "research-project" as const },
  };
  const plan: TaskExecutionPlan = {
    ...f.plan,
    target: target.identity,
    operation: { name: "complete", taskId: "done" },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  const reader = {
    listTasks: async () =>
      [{ ...f.live[0], id: "done", hidden: "false" }] as unknown as LiveTask[],
  };
  assert.equal(
    (await f.run({ plan, target, reader })).code,
    "preflight-unavailable",
  );
  f.live[0] = { id: "done", title: "Manual edit", status: "completed" };
  assert.equal((await f.run({ plan, target })).code, "stale-snapshot");
  assert.equal(
    await readConfiguredTaskPlan(f.stateRoot, plan.operationId),
    undefined,
  );
  assert.equal(f.counts().patches, 0);
});

it("refuses assigned, hierarchical, hidden, cancelled and ambiguous registered targets", async (t) => {
  for (const [fields, expected] of [
    [{ assignmentInfo: { surfaceType: "DOCUMENT" } }, "assigned-task"],
    [{ parent: "root" }, "task-hierarchy"],
    [{ hidden: true }, "hidden-task"],
    [{ deleted: true }, "task-cancelled"],
    [{}, "ambiguous-task"],
  ] as const) {
    const f = await fixture(t);
    f.live.push({
      id: "existing",
      title: "Selected",
      status: "needsAction",
      ...fields,
    });
    const row = {
      taskId: "existing",
      title: "Selected",
      status: "open" as const,
    };
    f.setRegister({
      listId: f.plan.listId,
      tasks: expected === "ambiguous-task" ? [row, row] : [row],
    });
    const plan: TaskExecutionPlan = {
      ...f.plan,
      operation: { name: "cancel", taskId: "existing" },
      expectedSnapshot: taskExecutionSnapshot(f.live),
    };
    assert.equal((await f.run({ plan })).code, expected);
    assert.equal(f.counts().deletes, 0);
  }
});

it("changes exact notes, do-date and selected provenance without overwriting unrelated provenance", async (t) => {
  const f = await fixture(t);
  f.live.push({
    id: "open",
    title: "Work",
    status: "needsAction",
    notes: "Old",
  });
  f.setRegister({
    listId: f.plan.listId,
    tasks: [
      {
        taskId: "open",
        title: "Work",
        notes: "Old",
        status: "open",
        provenance: { source: "prior", assessment: "retained" },
      },
    ],
  });
  const plan: TaskExecutionPlan = {
    ...f.plan,
    operation: {
      name: "change",
      taskId: "open",
      notes: "",
      doDate: "2026-12-05",
      provenance: { source: "approved" },
    },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  f.failLocalWrite(true);
  assert.equal((await f.run({ plan })).code, "local-recording-unverified");
  assert.equal(f.counts().patches, 1);
  f.failLocalWrite(false);
  assert.equal((await f.run({ plan })).outcome, "applied");
  assert.equal(f.counts().patches, 1);
  const row = f.register().tasks[0];
  assert.equal(row?.doDate, "2026-12-05");
  assert.equal(row?.notes, undefined);
  assert.deepEqual(row?.provenance, {
    source: "approved",
    assessment: "retained",
  });
  f.setRegister({
    listId: f.plan.listId,
    tasks: row
      ? [{ ...row, provenance: { source: "manual", assessment: "retained" } }]
      : [],
  });
  assert.equal((await f.run({ plan })).outcome, "uncertain");
  assert.equal(f.register().tasks[0]?.provenance?.source, "manual");
  assert.equal(f.counts().patches, 1);
  const localOnly: TaskExecutionPlan = {
    ...plan,
    operationId: "provenance-only",
    operation: {
      name: "change",
      taskId: "open",
      provenance: { milestone: "new" },
    },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  assert.equal((await f.run({ plan: localOnly })).outcome, "applied");
  assert.equal((await f.run({ plan: localOnly })).outcome, "applied");
  assert.equal(f.counts().patches, 1);
  assert.deepEqual(f.register().tasks[0]?.provenance, {
    source: "manual",
    assessment: "retained",
    milestone: "new",
  });
});

it("refuses a write that changed an unapproved field despite matching the requested status", async (t) => {
  const f = await fixture(t);
  f.live.push({
    id: "open",
    title: "Work",
    status: "needsAction",
    notes: "Retain",
  });
  f.setRegister({
    listId: f.plan.listId,
    tasks: [{ taskId: "open", title: "Work", notes: "Retain", status: "open" }],
  });
  const target = {
    ...f.target,
    identity: { ...f.target.identity, kind: "research-project" as const },
  };
  const plan: TaskExecutionPlan = {
    ...f.plan,
    target: target.identity,
    operation: { name: "complete", taskId: "open" },
    expectedSnapshot: taskExecutionSnapshot(f.live),
  };
  const writer = {
    ...f.writer,
    patchTask: async (
      input: Parameters<TaskOperationWriter["patchTask"]>[0],
    ) => {
      await f.writer.patchTask(input);
      Object.assign(f.live[0] ?? {}, { notes: "Contradictory" });
    },
  };
  assert.equal(
    (await f.run({ plan, target, writer })).code,
    "readback-conflict",
  );
  assert.equal((await f.run({ plan, target })).code, "readback-conflict");
  assert.equal(f.counts().patches, 1);
  assert.equal(f.register().tasks[0]?.status, "open");
});

it("includes assignment and deadline in the snapshot without changing unextended legacy digests", () => {
  const live: LiveTask = {
    id: "legacy",
    title: "Historical",
    status: "needsAction",
  };
  const legacy = taskExecutionSnapshot([live]);
  assert.equal(
    legacy,
    "4aee23a14016cd975f33c487338ff1c11aadfc0e35862d7dfe3e2bc4f73b85e8",
  );
  assert.notEqual(
    taskExecutionSnapshot([{ ...live, deadline: "2026-12-31" }]),
    legacy,
  );
  assert.notEqual(
    taskExecutionSnapshot([
      {
        ...live,
        assignmentInfo: {
          surfaceType: "DOCUMENT",
          driveResourceInfo: { driveFileId: "document" },
        },
      },
    ]),
    legacy,
  );
});

it("reconciles a legacy prepared create with an already-known exact identity", async (t) => {
  const f = await fixture(t);
  const scope = { operationId: f.plan.operationId, listId: f.plan.listId };
  await f.journal.withOwner(scope, (session) =>
    session.write({
      schemaVersion: 1,
      phase: "prepared",
      plan: f.plan,
      taskId: "legacy-known",
      planDigest: taskExecutionPlanDigest(f.plan),
    }),
  );
  f.live.push({
    id: "legacy-known",
    title: "Fixture task",
    status: "needsAction",
  });
  assert.equal((await f.run()).outcome, "applied");
  assert.equal(f.counts().creates, 0);
  assert.equal(f.register().tasks[0]?.provenance?.source, "fixture-source");
});
