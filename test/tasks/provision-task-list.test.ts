import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import {
  provisionTaskList,
  type TaskRegister,
  type TaskRegisterStore,
} from "../../src/tasks/index.js";
import type { TaskList } from "../../src/tasks/types.js";
import { journalFixture } from "../support/journal-process.js";

describe("Task-list provisioning", () => {
  it("provisions the exact list title carried by a research-project target", async (t) => {
    const state = await fixture(t);
    const lists: TaskList[] = [];
    let register: TaskRegister | undefined = { tasks: [] };
    const store: TaskRegisterStore = {
      read: async () => register,
      write: async (next) => {
        register = next;
      },
    };
    const created: string[] = [];

    const report = await provisionTaskList({
      target: {
        kind: "research-project",
        key: "ureca-y2",
        title: "URECA Y2",
      },
      state,
      reader: { listTaskLists: async () => [...lists] },
      writer: {
        createTaskList: async (title) => {
          created.push(title);
          lists.push({ id: "research-list", title });
          return { id: "research-list" };
        },
      },
      registerStore: store,
      apply: true,
    });

    assert.deepEqual(created, ["URECA Y2"]);
    assert.deepEqual(register, { listId: "research-list", tasks: [] });
    assert.deepEqual(report, {
      target: {
        kind: "research-project",
        key: "ureca-y2",
        title: "URECA Y2",
      },
      outcome: "provisioned",
      list: {
        title: "URECA Y2",
        action: "created",
        listId: "research-list",
      },
      register: "written",
    });
  });
});

async function fixture(t: TestContext) {
  const root = await journalFixture(t, "provision");
  const stateRoot = join(root, "private");
  const driveMount = join(root, "drive");
  await mkdir(stateRoot, { mode: 0o700 });
  await mkdir(driveMount);
  return { stateRoot, driveMount };
}

it("excludes competing targets with the same title and the same target after retitle", async (t) => {
  const state = await fixture(t);
  const target = {
    kind: "module" as const,
    key: "semester/module",
    title: "Module",
  };
  let register: TaskRegister | undefined;
  let creates = 0;
  const lists: TaskList[] = [];
  const ready = Promise.withResolvers();
  const gate = Promise.withResolvers();
  const input = {
    target,
    state,
    apply: true,
    registerStore: {
      read: async () => register,
      write: async (next: TaskRegister) => {
        register = next;
      },
    },
    reader: { listTaskLists: async () => [...lists] },
    writer: {
      createTaskList: async (title: string) => {
        creates += 1;
        ready.resolve(undefined);
        await gate.promise;
        lists.push({ id: "exact", title });
        return { id: "exact" };
      },
    },
  };
  const first = provisionTaskList(input);
  try {
    await Promise.race([ready.promise, first]);
    await assert.rejects(
      provisionTaskList({
        ...input,
        target: { ...target, key: "semester/other" },
      }),
      /Another invocation owns/u,
    );
    await assert.rejects(
      provisionTaskList({
        ...input,
        target: { ...target, title: "Changed title" },
      }),
      /Another invocation owns/u,
    );
    assert.equal(creates, 1);
    assert.equal(register, undefined);
  } finally {
    gate.resolve(undefined);
    await first;
  }
  assert.equal((await provisionTaskList(input)).list.action, "bound");
  assert.deepEqual(register, { listId: "exact", tasks: [] });
  assert.equal(creates, 1);
});

it("re-observes an uncertain create and refuses a second send while it is invisible", async (t) => {
  const state = await fixture(t);
  const lists: TaskList[] = [];
  let register: TaskRegister | undefined;
  let creates = 0;
  let registerWrites = 0;
  const input = {
    target: {
      kind: "research-project" as const,
      key: "fixture-project",
      title: "Original title",
    },
    state,
    apply: true,
    registerStore: {
      read: async () => register,
      write: async (next: TaskRegister) => {
        registerWrites += 1;
        register = next;
      },
    },
    reader: { listTaskLists: async () => [...lists] },
    writer: {
      createTaskList: async () => {
        creates += 1;
        throw new Error("Synthetic response loss.");
      },
    },
  };
  await assert.rejects(provisionTaskList(input), /response loss/u);
  await assert.rejects(
    provisionTaskList(input),
    /previous Task-list create remains unresolved/u,
  );
  const retitled = {
    ...input,
    target: { ...input.target, title: "Updated title" },
  };
  const retryFailure = await provisionTaskList(retitled).catch(
    (error: unknown) => error,
  );
  assert.equal(creates, 1);
  assert.match(
    String(retryFailure),
    /previous Task-list create remains unresolved/u,
  );
  lists.push({ id: "unrelated", title: "Updated title" });
  await assert.rejects(
    provisionTaskList(retitled),
    /previous Task-list create remains unresolved/u,
  );
  await assert.rejects(
    provisionTaskList({
      ...input,
      target: { ...input.target, key: "another-project" },
    }),
    /different target has an unresolved create/u,
  );
  assert.equal(register, undefined);
  assert.equal(creates, 1);
  lists.push({ id: "independent", title: "Original title" });
  await assert.rejects(
    provisionTaskList(retitled),
    /previous Task-list create remains unresolved/u,
  );
  await assert.rejects(
    provisionTaskList({
      ...input,
      target: { ...input.target, key: "another-project" },
      recoverCreate: {
        listId: "independent",
        ownerEvidence: "fixture-different-target",
      },
    }),
    /no unresolved Task-list create to recover/u,
  );
  assert.equal(register, undefined);
  assert.equal(registerWrites, 0);
  assert.equal(creates, 1);
});

it("retains a known create ID when reader visibility or local binding is delayed", async (t) => {
  const state = await fixture(t);
  const lists: TaskList[] = [];
  let creates = 0;
  let failRegisterWrite = true;
  let register: TaskRegister | undefined;
  const input = {
    target: {
      kind: "module" as const,
      key: "semester/module",
      title: "Module",
    },
    state,
    apply: true,
    registerStore: {
      read: async () => register,
      write: async (next: TaskRegister) => {
        if (failRegisterWrite)
          throw new Error("Synthetic register write failure.");
        register = next;
      },
    },
    reader: { listTaskLists: async () => [...lists] },
    writer: {
      createTaskList: async () => {
        creates += 1;
        return { id: "known" };
      },
    },
  };
  await assert.rejects(
    provisionTaskList(input),
    /not visible to the configured reader/u,
  );
  lists.push({ id: "unrelated", title: "Module" });
  await assert.rejects(
    provisionTaskList(input),
    /previous Task-list create remains unresolved/u,
  );
  assert.equal(register, undefined);
  lists.push({ id: "known", title: "Retitled" });
  await assert.rejects(
    provisionTaskList(input),
    /Synthetic register write failure/u,
  );
  assert.equal(register, undefined);
  failRegisterWrite = false;
  const result = await provisionTaskList({
    ...input,
    target: { ...input.target, title: "Retitled" },
  });
  assert.equal(result.list.listId, "known");
  assert.deepEqual(register, { listId: "known", tasks: [] });
  assert.equal(creates, 1);
});
