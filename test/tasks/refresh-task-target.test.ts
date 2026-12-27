import assert from "node:assert/strict";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";

import { createFileTaskRefreshReceiptStore } from "../../src/tasks/file-task-refresh-receipt-store.js";
import {
  refreshTaskTarget,
  type TaskRegister,
  type TaskRegisterStore,
} from "../../src/tasks/index.js";

import { journalFixture } from "../support/journal-process.js";

describe("Task-register refresh", () => {
  it("refreshes a research-project target through the shared pull-only kernel", async () => {
    let register: TaskRegister | undefined = {
      listId: "research-list",
      tasks: [],
    };
    const store: TaskRegisterStore = {
      read: async () => register,
      write: async (next) => {
        register = next;
      },
    };

    const report = await refreshTaskTarget(
      {
        identity: {
          kind: "research-project",
          key: "ureca-y2",
          title: "URECA Y2",
        },
        registerStore: store,
      },
      {
        listTasks: async ({ listId }) => {
          assert.equal(listId, "research-list");
          return [
            {
              id: "reading",
              title: "Read the first paper",
              status: "needsAction",
            },
          ];
        },
      },
    );

    const { generation, providerSnapshot, observedAt, ...legacyReport } =
      report;
    assert.match(generation ?? "", /^[a-f0-9]{64}$/u);
    assert.match(providerSnapshot ?? "", /^[a-f0-9]{64}$/u);
    assert.ok(observedAt);
    assert.deepEqual(legacyReport, {
      target: {
        kind: "research-project",
        key: "ureca-y2",
        title: "URECA Y2",
      },
      freshness: "fresh",
      listId: "research-list",
      counts: {
        tasks: 1,
        open: 1,
        completed: 0,
        cancelled: 0,
        unpushed: 0,
      },
      changes: { added: 1, updated: 0, cancelled: 0 },
    });
    assert.deepEqual(register?.tasks, [
      {
        taskId: "reading",
        title: "Read the first paper",
        status: "open",
      },
    ]);
  });
});

it("keeps the mirror unchanged when an existing freshness receipt is unreadable", async (t) => {
  const root = await journalFixture(t, "unreadable-freshness-receipt");
  const stateRoot = join(root, "private");
  const driveMount = join(root, "drive");
  await mkdir(stateRoot, { mode: 0o700 });
  await mkdir(driveMount);
  const identity = {
    kind: "research-project" as const,
    key: "fixture",
    title: "Fixture",
  };
  const receiptStore = createFileTaskRefreshReceiptStore({
    stateRoot,
    driveMount,
    target: identity,
  });
  let register: TaskRegister = { listId: "fixture-list", tasks: [] };
  const target = {
    identity,
    receiptStore,
    registerStore: {
      read: async () => register,
      write: async (next: TaskRegister) => {
        register = next;
      },
    },
  };
  assert.equal(
    (await refreshTaskTarget(target, { listTasks: async () => [] })).freshness,
    "fresh",
  );
  const receipts = join(stateRoot, "task-refresh-receipts");
  const [file] = await readdir(receipts);
  assert.ok(file);
  await writeFile(join(receipts, file), "invalid receipt");
  const changed = {
    listTasks: async () => [{ id: "new-task", title: "Provider task" }],
  };
  const report = await refreshTaskTarget(target, changed);
  assert.equal(report.freshness, "stale");
  assert.deepEqual(register, { listId: "fixture-list", tasks: [] });
});
