import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../../src/checksum.js";
import { moduleTaskProvenanceKeys } from "../../src/contract/task-register.js";
import { createFileTaskRecoveryStore } from "../../src/tasks/file-task-recovery-store.js";
import { createFileTaskRefreshReceiptStore } from "../../src/tasks/file-task-refresh-receipt-store.js";
import { createJsonTaskRegisterStore } from "../../src/tasks/json-task-register-store.js";
import {
  readTaskRegister,
  readTaskTargetRegister,
} from "../../src/tasks/read-task-register.js";
import {
  refreshTaskTargetSnapshot,
  refreshTaskTargets,
} from "../../src/tasks/refresh-task-registers.js";
import { taskExecutionSnapshot } from "../../src/tasks/task-execution-plan.js";
import { taskRegisterGeneration } from "../../src/tasks/task-refresh-receipt.js";
import type {
  LiveTask,
  TaskRefreshAttempt,
  TaskRegisterStore,
  TaskTargetIdentity,
} from "../../src/tasks/types.js";
import { journalProcess } from "../support/journal-process.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

const identity: TaskTargetIdentity = {
  kind: "module",
  key: "semester/module",
  title: "module",
};
const live: LiveTask[] = [
  { id: "task-1", title: "Provider task", status: "completed" },
];

async function fixture(
  targetIdentity = identity,
  listId = "list-1",
  taskId = "task-1",
) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-refresh-receipt-"));
  roots.push(root);
  const driveMount = join(root, "drive");
  const stateRoot = join(root, "private");
  const targetRoot = join(driveMount, "module");
  await mkdir(targetRoot, { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  const path = join(targetRoot, "tasks.json");
  await writeFile(
    path,
    JSON.stringify({
      owner_annotation: "keep",
      list_id: listId,
      local_policy: "keep",
      tasks: [
        {
          task_id: taskId,
          title: "Old task",
          status: "open",
          dismissed: true,
        },
        { title: "Manual draft", status: "open", manual_evidence: "keep" },
      ],
    }),
  );
  const registerStore = createJsonTaskRegisterStore({
    targetRoot,
    registerPath: "tasks.json",
    provenanceKeys: moduleTaskProvenanceKeys,
    stateRoot,
  });
  const receiptStore = createFileTaskRefreshReceiptStore({
    stateRoot,
    driveMount,
    target: targetIdentity,
  });
  const target = {
    identity: targetIdentity,
    registerStore,
    receiptStore,
    configBinding: "fixture-config",
  };
  return {
    root,
    stateRoot,
    driveMount,
    path,
    registerStore,
    receiptStore,
    target,
  };
}

describe("verified Task-register reads and private receipts", () => {
  it("returns rows, counts and receipt from one readback while retaining owner JSON", async () => {
    const f = await fixture();
    let reads = 0;
    const store: TaskRegisterStore = {
      read: async () => {
        reads += 1;
        assert.ok(
          reads <= 2,
          "read-register must not make an unguarded third read",
        );
        return await f.registerStore.read();
      },
      write: async (register) => await f.registerStore.write(register),
    };
    const result = await readTaskRegister({
      target: {
        semester: "semester",
        module: "module",
        registerStore: store,
        receiptStore: f.receiptStore,
        configBinding: "fixture-config",
      },
      reader: { listTasks: async () => live },
    });
    assert.equal(result.outcome, "read");
    assert.equal(reads, 2);
    assert.equal(result.register.counts.tasks, result.tasks.length);
    assert.deepEqual(
      result.tasks.map((task) => task.status),
      ["completed", "open"],
    );
    assert.equal(result.register.providerSnapshot, taskExecutionSnapshot(live));
    assert.equal(
      result.register.generation,
      taskRegisterGeneration({ listId: "list-1", tasks: result.tasks }),
    );
    const receipt = await f.receiptStore.read();
    assert.deepEqual(receipt, result.register.receipt);
    assert.equal(receipt?.configBinding, "fixture-config");
    assert.equal(receipt?.lastSuccess?.generation, result.register.generation);
    const bytes = await readFile(f.path, "utf8");
    const persisted = JSON.parse(bytes);
    assert.equal(persisted.owner_annotation, "keep");
    assert.equal(persisted.tasks[0].dismissed, true);
    assert.equal(persisted.tasks[1].manual_evidence, "keep");
    const before = await stat(f.path);
    const repeat = await readTaskTargetRegister({
      target: f.target,
      reader: { listTasks: async () => live },
    });
    assert.equal(repeat.outcome, "read");
    assert.equal((await stat(f.path)).mtimeMs, before.mtimeMs);
    assert.equal(repeat.register.generation, result.register.generation);
  });

  it("reports a failed final read as stale with earlier rows and matching counts", async () => {
    const f = await fixture();
    let reads = 0;
    const result = await readTaskTargetRegister({
      target: {
        ...f.target,
        registerStore: {
          read: async () => {
            if (++reads === 2) throw new Error("readback unavailable");
            return await f.registerStore.read();
          },
          write: async (register) => await f.registerStore.write(register),
        },
      },
      reader: { listTasks: async () => live },
    });
    assert.equal(result.outcome, "stale");
    assert.equal(result.register.freshness, "stale");
    assert.equal(result.tasks[0]?.title, "Old task");
    assert.equal(result.register.counts.tasks, result.tasks.length);
    assert.equal(result.register.providerSnapshot, undefined);
    assert.equal(result.register.generation, undefined);
    assert.ok(result.register.failure);
    assert.equal((await f.receiptStore.read())?.lastSuccess, null);
  });

  it("refuses fresh-empty when the final register disappears", async () => {
    const f = await fixture();
    const result = await readTaskTargetRegister({
      target: {
        ...f.target,
        registerStore: {
          read: async () => await f.registerStore.read(),
          write: async (register) => {
            await f.registerStore.write(register);
            await rm(f.path);
          },
        },
      },
      reader: { listTasks: async () => live },
    });
    assert.equal(result.outcome, "stale");
    assert.equal(result.tasks.length, 2);
    assert.equal(result.register.counts.tasks, 2);
    assert.match(result.register.failure?.message ?? "", /disappeared/u);
    assert.equal(result.register.providerSnapshot, undefined);
  });

  it("reports changed readback rows as stale and preserves the preceding success receipt", async () => {
    const f = await fixture();
    const first = await readTaskTargetRegister({
      target: f.target,
      reader: { listTasks: async () => live },
    });
    const result = await readTaskTargetRegister({
      target: {
        ...f.target,
        registerStore: {
          read: async () => await f.registerStore.read(),
          write: async (register) => {
            await f.registerStore.write(register);
            await writeFile(
              f.path,
              JSON.stringify({
                list_id: "list-1",
                tasks: [{ title: "Owner replacement", status: "open" }],
              }),
            );
          },
        },
      },
      reader: {
        listTasks: async () =>
          live.map((row) => ({ ...row, title: "Provider revision" })),
      },
    });
    assert.equal(result.outcome, "stale");
    assert.deepEqual(result.tasks, [
      { title: "Owner replacement", status: "open" },
    ]);
    assert.equal(result.register.counts.tasks, 1);
    assert.equal(result.register.providerSnapshot, undefined);
    assert.equal(result.register.receipt?.freshness, "stale");
    assert.deepEqual(
      result.register.receipt?.lastSuccess,
      first.register.receipt?.lastSuccess,
    );
  });

  it("retains last-success generation when the provider fails and isolates the next target", async () => {
    const f = await fixture();
    const first = await readTaskTargetRegister({
      target: f.target,
      reader: { listTasks: async () => live },
    });
    const secondIdentity = {
      ...identity,
      key: "semester/other",
      title: "Other",
    };
    const second = await fixture(secondIdentity, "list-2", "task-2");
    const reports = await refreshTaskTargets({
      targets: [f.target, second.target],
      reader: {
        listTasks: async ({ listId }) => {
          if (listId === "list-1") throw new Error("provider unavailable");
          assert.equal(listId, "list-2");
          return [
            { id: "task-2", title: "Other provider task", status: "completed" },
          ];
        },
      },
    });
    assert.equal(reports[0]?.freshness, "stale");
    assert.equal(reports[1]?.freshness, "fresh");
    assert.deepEqual(
      (await second.receiptStore.read())?.target,
      secondIdentity,
    );
    assert.equal((await second.receiptStore.read())?.listId, "list-2");
    assert.deepEqual(
      (await f.receiptStore.read())?.lastSuccess,
      first.register.receipt?.lastSuccess,
    );
    assert.equal(reports[0]?.providerSnapshot, undefined);
  });

  it("keeps a newer no-change receipt matched to the register when an older refresh was still capturing", async () => {
    const f = await fixture();
    const bytes = await readFile(f.path);
    const current: LiveTask[] = [{ id: "task-1", title: "Old task" }];
    const recoveryStore = createFileTaskRecoveryStore({
      stateRoot: f.stateRoot,
      excludedRoots: [f.driveMount],
    });
    const captured = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const older = refreshTaskTargetSnapshot(
      {
        ...f.target,
        recoveryStore: {
          ...recoveryStore,
          async capture(input) {
            const snapshot = await recoveryStore.capture(input);
            captured.resolve();
            await resume.promise;
            return snapshot;
          },
        },
      },
      {
        listId: "list-1",
        live,
        observedAt: "2026-10-28T00:01:00.000Z",
      },
    );
    await Promise.race([
      captured.promise,
      older.then(() => assert.fail("The older refresh never reached capture")),
    ]);
    let newer: Awaited<ReturnType<typeof refreshTaskTargetSnapshot>>;
    try {
      newer = await refreshTaskTargetSnapshot(
        { ...f.target, recoveryStore },
        {
          listId: "list-1",
          live: current,
          observedAt: "2026-10-28T00:02:00.000Z",
        },
      );
    } finally {
      resume.resolve();
    }

    const refused = (await older).report;
    assert.equal(newer.report.freshness, "fresh");
    assert.deepEqual(newer.report.changes, {
      added: 0,
      updated: 0,
      cancelled: 0,
    });
    assert.equal(refused.freshness, "stale");
    assert.match(refused.failure?.message ?? "", /newer Task observation/u);
    const receipt = await f.receiptStore.read();
    const register = await f.registerStore.read();
    assert.ok(register);
    assert.equal(receipt?.generation, taskRegisterGeneration(register));
    assert.deepEqual(receipt, newer.report.receipt);
    assert.deepEqual(await readFile(f.path), bytes);
  });

  it("leaves the register untouched while another process owns its receipt and refreshes an independent target", async (t) => {
    const f = await fixture();
    const bytes = await readFile(f.path);
    const register = await f.registerStore.read();
    assert.ok(register);
    const current: LiveTask[] = [{ id: "task-1", title: "Old task" }];
    const attempt: TaskRefreshAttempt = {
      schemaVersion: 1,
      target: identity,
      listId: "list-1",
      freshness: "fresh",
      observedAt: "2026-10-28T00:02:00.000Z",
      generation: taskRegisterGeneration(register),
      providerSnapshot: taskExecutionSnapshot(current),
    };
    const driver = fileURLToPath(
      new URL("../support/task-refresh-receipt-child.js", import.meta.url),
    );
    const input = join(f.root, "receipt-publisher-input.json");
    await writeFile(
      input,
      JSON.stringify({
        stateRoot: f.stateRoot,
        driveMount: f.driveMount,
        target: identity,
        attempt,
      }),
    );
    const publisher = journalProcess(t, f.root, "receipt-publisher", [
      driver,
      input,
      "hold",
    ]);
    await publisher.wait("receipt-owned");

    const otherIdentity = { ...identity, key: "semester/other" };
    const other = await fixture(otherIdentity);
    let blocked: Awaited<ReturnType<typeof refreshTaskTargetSnapshot>>;
    let independent: Awaited<ReturnType<typeof readTaskTargetRegister>>;
    try {
      blocked = await refreshTaskTargetSnapshot(f.target, {
        listId: "list-1",
        live,
        observedAt: "2026-10-28T00:01:00.000Z",
      });
      independent = await readTaskTargetRegister({
        target: {
          ...other.target,
          receiptStore: createFileTaskRefreshReceiptStore({
            stateRoot: f.stateRoot,
            driveMount: f.driveMount,
            target: otherIdentity,
          }),
        },
        reader: { listTasks: async () => current },
      });
    } finally {
      publisher.release();
      const exited = await publisher.done;
      assert.equal(exited.code, 0, exited.stderr);
    }
    assert.equal(blocked.report.freshness, "stale");
    assert.match(
      blocked.report.failure?.message ?? "",
      /Another invocation owns/u,
    );
    assert.equal(independent.outcome, "read");
    const receipt = await f.receiptStore.read();
    assert.equal(receipt?.generation, attempt.generation);
    assert.deepEqual(await readFile(f.path), bytes);
  });

  it("marks successful register IO stale when receipt publication cannot persist", async () => {
    const f = await fixture();
    const result = await readTaskTargetRegister({
      target: {
        ...f.target,
        registerStore: {
          read: () => f.registerStore.read(),
          async write(register) {
            await f.registerStore.write(register);
            const key = sha256(JSON.stringify([identity.kind, identity.key]));
            await mkdir(
              join(f.stateRoot, "task-refresh-receipts", `${key}.json`),
            );
          },
        },
      },
      reader: { listTasks: async () => live },
    });
    assert.equal(result.outcome, "stale");
    assert.equal(result.tasks[0]?.status, "completed");
    assert.equal(result.register.counts.tasks, result.tasks.length);
    assert.equal(result.register.providerSnapshot, undefined);
    assert.match(result.register.failure?.message ?? "", /receipt/u);
  });

  it("reads absent receipts without creating directories and refuses corrupt prior receipts", async () => {
    const f = await fixture();
    const before = await readdir(f.stateRoot);
    assert.equal(await f.receiptStore.read(), undefined);
    assert.deepEqual(await readdir(f.stateRoot), before);
    await readTaskTargetRegister({
      target: f.target,
      reader: { listTasks: async () => live },
    });
    const directory = join(f.stateRoot, "task-refresh-receipts");
    const filename = (await readdir(directory)).find((name) =>
      name.endsWith(".json"),
    );
    assert.ok(filename);
    const receiptPath = join(directory, filename);
    await writeFile(receiptPath, "{broken");
    await assert.rejects(f.receiptStore.read(), /receipt is invalid/u);
    const beforeRegister = await readFile(f.path);
    const result = await readTaskTargetRegister({
      target: f.target,
      reader: { listTasks: async () => [] },
    });
    assert.equal(result.outcome, "stale");
    assert.deepEqual(await readFile(f.path), beforeRegister);
    assert.equal(await readFile(receiptPath, "utf8"), "{broken");
  });

  it("persists separate target receipts in one private state root", async () => {
    const f = await fixture();
    const otherIdentity: TaskTargetIdentity = {
      kind: "research-project",
      key: "research",
      title: "Research",
    };
    const targetRoot = join(f.driveMount, "research");
    await mkdir(targetRoot);
    await writeFile(
      join(targetRoot, "tasks.json"),
      JSON.stringify({ list_id: "research-list", tasks: [] }),
    );
    const receiptStore = createFileTaskRefreshReceiptStore({
      stateRoot: f.stateRoot,
      driveMount: f.driveMount,
      target: otherIdentity,
    });
    const other = {
      identity: otherIdentity,
      registerStore: createJsonTaskRegisterStore({
        targetRoot,
        registerPath: "tasks.json",
        provenanceKeys: moduleTaskProvenanceKeys,
        stateRoot: f.stateRoot,
      }),
      receiptStore,
    };
    const reports = await refreshTaskTargets({
      targets: [f.target, other],
      reader: {
        listTasks: async ({ listId }) => (listId === "list-1" ? live : []),
      },
    });
    assert.deepEqual(
      reports.map((report) => report.freshness),
      ["fresh", "fresh"],
    );
    assert.equal((await f.receiptStore.read())?.listId, "list-1");
    assert.equal((await receiptStore.read())?.listId, "research-list");
    assert.notEqual(reports[0]?.generation, reports[1]?.generation);
    assert.equal(
      (await readdir(join(f.stateRoot, "task-refresh-receipts"))).filter(
        (name) => name.endsWith(".json"),
      ).length,
      2,
    );
  });

  it("refuses receipt storage inside the Drive mount without creating receipt files", async () => {
    const f = await fixture();
    const receiptStore = createFileTaskRefreshReceiptStore({
      stateRoot: f.driveMount,
      driveMount: f.driveMount,
      target: identity,
    });
    await assert.rejects(receiptStore.read(), /outside the Drive mount/u);
    const result = await readTaskTargetRegister({
      target: { ...f.target, receiptStore },
      reader: { listTasks: async () => live },
    });
    assert.equal(result.outcome, "stale");
    assert.deepEqual(await readdir(f.driveMount), ["module"]);
  });
});
