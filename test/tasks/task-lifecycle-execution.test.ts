import assert from "node:assert/strict";
import { it } from "node:test";
import { createTaskLifecycleExecutionChecks } from "../../src/tasks/configured-task-executor.js";
import { parseTaskExecutionPlan } from "../../src/tasks/task-execution-plan.js";
import type { TaskExecutionPlan } from "../../src/tasks/task-execution-types.js";
import {
  emptyTaskLifecycleState,
  recordTaskLifecycle,
  type TaskLifecycleEntry,
} from "../../src/tasks/task-lifecycle.js";

function fixture() {
  const entry: TaskLifecycleEntry = {
    target: { kind: "module", key: "semester/fixture" },
    occurrenceId: "stable-source:occurrence",
    source: { kind: "assessment", id: "stable-source" },
    disposition: "active",
    recordedAt: "2026-10-28T08:00:00Z",
    evidenceRef: "operation:original",
    providers: [
      {
        canonical: { listId: "fixture-list", taskId: "canonical-task" },
        aliases: [
          {
            identity: { listId: "fixture-list", taskId: "verified-alias" },
            verifiedAt: "2026-10-28T07:00:00Z",
            evidenceRef: "fixture-exact-identity",
          },
        ],
      },
    ],
  };
  let state = recordTaskLifecycle(emptyTaskLifecycleState(), entry);
  let writes = 0;
  const session = {
    read: async () => structuredClone(state),
    record: async (entry: TaskLifecycleEntry) => {
      writes++;
      state = recordTaskLifecycle(state, entry);
      return state;
    },
  };
  const plan: TaskExecutionPlan = {
    schemaVersion: 1,
    operationId: "fixture-operation",
    target: { ...entry.target, title: "Fixture" },
    listId: "fixture-list",
    expectedSnapshot: "a".repeat(64),
    operation: { name: "complete", taskId: "canonical-task" },
    policyVersion: "fixture-policy",
  };
  const before = {
    plan,
    live: [],
    register: { listId: plan.listId, tasks: [] },
  };
  return {
    entry,
    plan,
    session,
    before,
    state: () => state,
    writes: () => writes,
  };
}

it("completion and dismissal resolve the original source occurrence through the latest canonical ID", async () => {
  for (const name of ["complete", "cancel"] as const) {
    const taskId = "canonical-task";
    const test = fixture();
    test.plan.operation = { name, taskId };
    const checks = await createTaskLifecycleExecutionChecks(
      test.session,
      test.plan,
      () => "2026-10-28T09:00:00Z",
    );
    assert.equal(await checks.beforeWrite?.(test.before), undefined);
    await checks.afterApplied?.({ plan: test.plan, taskId, live: [] });
    assert.equal(test.state().entries.length, 1);
    const entry = test.state().entries[0];
    assert.ok(entry);
    assert.equal(entry.occurrenceId, "stable-source:occurrence");
    assert.equal(
      entry.disposition,
      name === "complete" ? "completed" : "owner-dismissed",
    );
    assert.deepEqual(entry.source, test.entry.source);
    assert.deepEqual(entry.providers, test.entry.providers);
  }
});

it("a conflicting caller source occurrence refuses before any lifecycle mutation", async () => {
  const test = fixture();
  test.plan.sourceOccurrenceId = "another-source:occurrence";
  const checks = await createTaskLifecycleExecutionChecks(
    test.session,
    test.plan,
  );
  assert.equal(
    await checks.beforeWrite?.(test.before),
    "source-occurrence-mismatch",
  );
  assert.equal(test.writes(), 0);
  await assert.rejects(
    checks.afterApplied?.({
      plan: test.plan,
      taskId: "canonical-task",
      live: [],
    }) ?? Promise.resolve(),
    /conflicts with the selected occurrence/u,
  );
  assert.equal(test.writes(), 0);
});

it("terminal replay preserves original disposition evidence and revision", async () => {
  const test = fixture();
  await test.session.record({ ...test.entry, disposition: "owner-dismissed" });
  const previous = test.state();
  const writes = test.writes();
  const checks = await createTaskLifecycleExecutionChecks(
    test.session,
    test.plan,
  );
  assert.equal(await checks.beforeWrite?.(test.before), "owner-dismissed");
  await checks.afterApplied?.({
    plan: test.plan,
    taskId: "canonical-task",
    live: [],
  });
  assert.equal(test.writes(), writes);
  assert.deepEqual(test.state(), previous);
});

it("refuses unsupported clock placement and accepts one exact calendar day", async () => {
  const test = fixture();
  assert.throws(() => parseTaskExecutionPlan({ ...test.plan, timing: {} }));
  test.plan.operation = {
    name: "change",
    taskId: "canonical-task",
    doDate: "2026-10-28",
  };
  const checks = await createTaskLifecycleExecutionChecks(
    test.session,
    test.plan,
  );
  assert.equal(await checks.beforeWrite?.(test.before), undefined);
  assert.equal(test.writes(), 0);
});

it("a dismissed logical occurrence refuses recreation under a new provider ID", async () => {
  const test = fixture();
  await test.session.record({ ...test.entry, disposition: "owner-dismissed" });
  test.plan.operation = { name: "create", title: "Same work recreated" };
  test.plan.sourceOccurrenceId = test.entry.occurrenceId;
  const checks = await createTaskLifecycleExecutionChecks(
    test.session,
    test.plan,
  );
  assert.equal(await checks.beforeWrite?.(test.before), "owner-dismissed");
});

it("refuses alias-only and superseded provider IDs before mutation", async () => {
  const f = fixture();
  f.plan.operation = { name: "cancel", taskId: "verified-alias" };
  const alias = await createTaskLifecycleExecutionChecks(f.session, f.plan);
  assert.equal(await alias.beforeWrite?.(f.before), "alias-only-task");
  await f.session.record({
    ...f.entry,
    providers: [
      ...f.entry.providers,
      {
        canonical: { listId: "fixture-list", taskId: "replacement" },
        aliases: [],
      },
    ],
  });
  f.plan.operation = { name: "cancel", taskId: "canonical-task" };
  const superseded = await createTaskLifecycleExecutionChecks(
    f.session,
    f.plan,
  );
  assert.equal(await superseded.beforeWrite?.(f.before), "superseded-task");
  assert.equal(
    await superseded.beforeFinalize?.("canonical-task"),
    "superseded-task",
  );
});

it("finalization reads the exact lifecycle entry back", async () => {
  const f = fixture();
  const checks = await createTaskLifecycleExecutionChecks(
    { ...f.session, record: async () => f.state() },
    f.plan,
    () => "2026-10-28T09:00:00Z",
  );
  await assert.rejects(
    checks.afterApplied?.({
      plan: f.plan,
      taskId: "canonical-task",
      live: [],
    }) ?? Promise.resolve(),
    /did not read back/u,
  );
});

it("does not rebind a created task when an occurrence acquired a conflicting canonical ID", async () => {
  const f = fixture();
  f.plan.operation = { name: "create", title: "Pending creation" };
  f.plan.sourceOccurrenceId = f.entry.occurrenceId;
  const checks = await createTaskLifecycleExecutionChecks(f.session, f.plan);
  assert.equal(
    await checks.beforeFinalize?.("different-id"),
    "source-already-bound",
  );
  assert.equal(f.writes(), 0);
});

it("a reserved Finish occurrence cannot be attached to an unbound provider Task", async () => {
  const f = fixture();
  const occurrenceId = `finish-clock:${"a".repeat(64)}`;
  f.plan.operation = { name: "complete", taskId: "unbound-task" };
  f.plan.sourceOccurrenceId = occurrenceId;
  const checks = await createTaskLifecycleExecutionChecks(f.session, f.plan);
  assert.equal(checks.boundOccurrenceId, undefined);
  assert.equal(
    await checks.beforeWrite?.(f.before),
    "source-occurrence-mismatch",
  );

  delete f.plan.sourceOccurrenceId;
  const unresolvedCreate = await createTaskLifecycleExecutionChecks(
    f.session,
    f.plan,
    undefined,
    occurrenceId,
  );
  assert.equal(
    await unresolvedCreate.beforeWrite?.(f.before),
    "source-occurrence-mismatch",
  );
  assert.equal(f.writes(), 0);
});
