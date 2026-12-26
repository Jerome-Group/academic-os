import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import type {
  TaskOperation,
  TaskOperationWriter,
  TaskRegisterTarget,
} from "../../src/tasks/index.js";
import { executeTaskPlan } from "../../src/tasks/task-execution.js";
import { taskExecutionSnapshot } from "../../src/tasks/task-execution-plan.js";
import type { TaskExecutionPlan } from "../../src/tasks/task-execution-types.js";
import { createFileTaskOperationJournal } from "../../src/tasks/task-operation-journal-file.js";

const existing = { id: "known-task", title: "Existing" };
const operations: TaskOperation[] = [
  { name: "create", title: "Created" },
  { name: "change", taskId: existing.id, title: "Changed" },
  { name: "complete", taskId: existing.id },
  { name: "cancel", taskId: existing.id },
];

async function fixture(t: TestContext, operation: TaskOperation) {
  const root = await mkdtemp(join(tmpdir(), "aos-task-operation-proof-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let localWrites = 0;
  const target: TaskRegisterTarget = {
    identity: { kind: "research-project", key: "fixture", title: "Fixture" },
    registerStore: {
      read: async () => ({
        listId: "list",
        tasks: [{ taskId: existing.id, title: existing.title, status: "open" }],
      }),
      write: async () => {
        localWrites++;
      },
    },
  };
  const writer: TaskOperationWriter = {
    createTask: async () => ({ id: "created-task" }),
    patchTask: async () => {},
    deleteTask: async () => {},
    readTask: async () => {
      throw new Error("Readback unavailable.");
    },
  };
  const live = [existing];
  const plan: TaskExecutionPlan = {
    schemaVersion: 1,
    operationId: "exact-operation",
    target: target.identity,
    listId: "list",
    expectedSnapshot: taskExecutionSnapshot(live),
    operation,
    policyVersion: "fixture",
    ...(operation.name === "create"
      ? { sourceOccurrenceId: "fixture/creation-1" }
      : {}),
  };
  return {
    run: (overrides: Partial<TaskOperationWriter> = {}) =>
      executeTaskPlan({
        plan,
        target,
        journal: createFileTaskOperationJournal(root),
        reader: { listTasks: async () => live },
        writer: { ...writer, ...overrides },
      }),
    localWrites: () => localWrites,
  };
}

it("retains independently known IDs when exact verification is unavailable", async (t) => {
  for (const operation of operations) {
    const f = await fixture(t, operation);
    const report = await f.run();
    assert.equal(report.outcome, "uncertain");
    assert.equal(report.code, "readback-unavailable");
    assert.equal(
      report.taskId,
      operation.name === "create" ? "created-task" : existing.id,
    );
    assert.equal(f.localWrites(), 0);
  }
});

it("keeps transport failures and ambiguous HTTP responses unverified and does not resend", async (t) => {
  for (const [status, operation] of [
    [null, operations[0]],
    [503, operations[1]],
    [408, operations[2]],
    [429, operations[3]],
  ] as const) {
    assert.ok(operation);
    const f = await fixture(t, operation);
    let sends = 0;
    const loseResponse = async (): Promise<never> => {
      sends++;
      throw Object.assign(new Error("Synthetic provider response lost"), {
        ...(status === null ? {} : { response: { status } }),
      });
    };
    const writer = {
      createTask: loseResponse,
      patchTask: loseResponse,
      deleteTask: loseResponse,
    };
    const report = await f.run(writer);
    assert.equal(report.outcome, "uncertain");
    assert.equal(report.code, "provider-outcome-unknown");
    assert.equal(
      report.taskId,
      operation.name === "create" ? null : existing.id,
    );
    assert.equal((await f.run(writer)).outcome, "uncertain");
    assert.equal(sends, 1);
    assert.equal(f.localWrites(), 0);
  }
});

it("does not report a local provenance change that the register failed to retain", async (t) => {
  const f = await fixture(t, {
    name: "change",
    taskId: existing.id,
    provenance: { source: "new-source" },
  });
  const report = await f.run({
    readTask: async () => existing,
    patchTask: async () => assert.fail("Provenance sends no provider PATCH."),
  });
  assert.equal(f.localWrites(), 1);
  assert.equal(report.outcome, "uncertain");
  assert.equal(report.code, "local-recording-unverified");
  assert.equal(report.taskId, existing.id);
});
