import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { createFileTaskRecoveryStore } from "../../src/tasks/file-task-recovery-store.js";
import {
  taskExecutionPlanDigest,
  taskExecutionSnapshot,
} from "../../src/tasks/task-execution-plan.js";
import type {
  TaskOperationJournalRecord,
  TaskOperationJournalSession,
} from "../../src/tasks/task-execution-types.js";
import {
  createFileTaskOperationJournal,
  creationHistoryRevision,
  findTaskCreationSource,
  readTaskCreationHistory,
  readTaskOperationPlan,
  readTaskOperationRecord,
  TaskOperationOwnershipError,
} from "../../src/tasks/task-operation-journal-file.js";

it("refuses a racing history scan and preserves an unchanged snapshot after an unrelated journal change", async (t) => {
  const f = await fixture(t);
  const sibling = await mkdtemp(join(tmpdir(), "academic-os-excluded-"));
  t.after(() => rm(sibling, { recursive: true, force: true }));
  const target = { kind: "module" as const, key: "other", title: "Other" };
  const listId = "other";
  let scans = 0;
  let race = true;
  const store = createFileTaskRecoveryStore({
    stateRoot: f.root,
    excludedRoots: [sibling],
    history: {
      revision: () => creationHistoryRevision(f.root),
      read: async () => {
        if (race) {
          race = false;
          await mkdir(join(f.root, "task-operations"), { mode: 0o700 });
        } else scans++;
        assert.deepEqual(
          await readTaskCreationHistory(f.root, { target, listId }),
          [],
        );
        return [];
      },
    },
  });
  const pull = () =>
    store.capture({
      target,
      listId,
      register: { listId, tasks: [] },
      live: [],
      reason: "refresh",
    });
  await assert.rejects(pull(), /history changed during refresh/u);
  const original = await pull();
  assert.equal(scans, 1);
  await f.journal.withOwner(f.scope, async (session) =>
    session.write(f.record),
  );
  assert.deepEqual(await pull(), original);
  assert.equal(scans, 2);
});

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-task-journal-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const plan = {
    schemaVersion: 1 as const,
    operationId: "operation",
    listId: "list",
    target: {
      kind: "module" as const,
      key: "fixture/module",
      title: "Fixture",
    },
    expectedSnapshot: taskExecutionSnapshot([]),
    operation: { name: "create" as const, title: "Fixture" },
    sourceOccurrenceId: "source/1",
    policyVersion: "v1",
  };
  const record: TaskOperationJournalRecord = {
    schemaVersion: 1,
    plan,
    planDigest: taskExecutionPlanDigest(plan),
    phase: "prepared",
    taskId: null,
  };
  return {
    root,
    record,
    scope: { operationId: "operation", listId: "list" },
    journal: createFileTaskOperationJournal(root),
  };
}

it("persists uncertainty and a returned identity before independent recovery", async (t) => {
  const f = await fixture(t);
  await f.journal.withOwner(f.scope, async (session) => {
    await session.write(f.record);
    await session.write({ ...f.record, phase: "uncertain" });
    await session.write({ ...f.record, phase: "uncertain", taskId: "known" });
  });
  await assert.rejects(
    createFileTaskOperationJournal(f.root).withOwner(
      f.scope,
      async (session) => {
        assert.deepEqual(await session.read(), {
          ...f.record,
          phase: "uncertain",
          taskId: "known",
        });
        await assert.rejects(
          session.write(f.record),
          /cannot rewind|identity changed/u,
        );
      },
    ),
    /cannot rewind|identity changed/u,
  );
  assert.equal(
    (await readdir(join(f.root, "task-operations"))).some((name) =>
      name.endsWith(".lock"),
    ),
    false,
  );
});

it("reuses a synced source reservation only within its owner and unchanged revision", async (t) => {
  const f = await fixture(t);
  const { target, sourceOccurrenceId } = f.record.plan;
  assert(sourceOccurrenceId);
  const scope = {
    ...f.scope,
    sourceOccurrence: { target, id: sourceOccurrenceId },
  };
  const claimKey = sha256(
    JSON.stringify([target.kind, target.key, sourceOccurrenceId]),
  );
  const path = join(f.root, "task-operations", `source-${claimKey}.json`);
  const inode = async () => (await lstat(path, { bigint: true })).ino;
  const uncertain = { ...f.record, phase: "uncertain" as const };
  const contents = JSON.stringify({ operationId: scope.operationId });
  let initial: bigint | undefined;
  await f.journal.withOwner(scope, async (session) => {
    await session.write(f.record);
    initial = await inode();
    await session.write(uncertain);
    assert.equal(await inode(), initial);
  });

  await assert.rejects(
    f.journal.withOwner(scope, async (session) => {
      await session.write(uncertain);
      const first = await inode();
      assert.notEqual(first, initial);
      const replacement = `${path}.replacement`;
      await writeFile(replacement, contents, { mode: 0o600 });
      const replaced = (await lstat(replacement, { bigint: true })).ino;
      await rename(replacement, path);
      await session.write(uncertain);
      assert.notEqual(await inode(), replaced);

      const edited = await inode();
      await utimes(path, 0, 0);
      await session.write(uncertain);
      assert.notEqual(await inode(), edited);

      await unlink(path);
      await session.write(uncertain);
      assert.equal(await readFile(path, "utf8"), contents);

      const malformed = '{"operationId":17}';
      await writeFile(path, malformed);
      await assert.rejects(
        session.write({ ...uncertain, taskId: "known" }),
        /Invalid source occurrence reservation/u,
      );
      assert.equal(await readFile(path, "utf8"), malformed);
    }),
    /Invalid source occurrence reservation/u,
  );
  assert.deepEqual(
    await readTaskOperationRecord(f.root, scope.operationId),
    uncertain,
  );
});

it("retains legacy ownership evidence instead of automatically deleting it", async (t) => {
  const f = await fixture(t);
  const directory = join(f.root, "task-operations");
  await mkdir(directory, { mode: 0o700 });
  const lock = join(directory, `${sha256("list:list")}.lock`);
  await writeFile(lock, "999999999");
  await assert.rejects(
    f.journal.withOwner(f.scope, async () => undefined),
    TaskOperationOwnershipError,
  );
  assert.equal(await readFile(lock, "utf8"), "999999999");
});

it("revokes sessions after ownership ends", async (t) => {
  const f = await fixture(t);
  let retained: TaskOperationJournalSession | undefined;
  await f.journal.withOwner(f.scope, async (session) => {
    retained = session;
  });
  assert.ok(retained);
  await assert.rejects(retained.read(), /ownership has ended/u);
  await assert.rejects(retained.write(f.record), /ownership has ended/u);
});

it("rejects corrupt journals without replacing their evidence", async (t) => {
  const f = await fixture(t);
  const directory = join(f.root, "task-operations");
  await mkdir(directory, { mode: 0o700 });
  const path = join(directory, `${sha256("operation")}.json`);
  await writeFile(path, "{");
  await assert.rejects(
    f.journal.withOwner(f.scope, async (session) => session.read()),
    SyntaxError,
  );
  assert.equal(await readFile(path, "utf8"), "{");
});

it("resolves a known created ID to its original exact source before lifecycle finalization", async (t) => {
  const f = await fixture(t);
  await f.journal.withOwner(f.scope, async (session) => {
    await session.write(f.record);
    await session.write({ ...f.record, phase: "uncertain", taskId: "known" });
  });
  await writeFile(
    join(f.root, "task-operations", "source-not-a-journal.json"),
    "reservation evidence",
  );
  const identity = {
    target: f.record.plan.target,
    listId: "list",
    taskId: "known",
  };
  assert.deepEqual(await findTaskCreationSource(f.root, identity), {
    sourceOccurrenceId: "source/1",
    operationId: "operation",
    phase: "uncertain",
  });
  assert.equal(
    await findTaskCreationSource(f.root, { ...identity, taskId: "other" }),
    undefined,
  );
  assert.equal(
    await findTaskCreationSource(f.root, { ...identity, listId: "other" }),
    undefined,
  );
  assert.equal(
    await findTaskCreationSource(f.root, {
      ...identity,
      target: { ...identity.target, key: "other" },
    }),
    undefined,
  );
});

it("reads an exact persisted plan and refuses evidence stored under a different operation ID", async (t) => {
  const f = await fixture(t);
  await f.journal.withOwner(f.scope, (session) => session.write(f.record));
  assert.deepEqual(
    await readTaskOperationPlan(f.root, f.scope.operationId),
    f.record.plan,
  );
  const journal = join(f.root, "task-operations");
  const original = join(journal, `${sha256(f.scope.operationId)}.json`);
  const other = join(journal, `${sha256("other-operation")}.json`);
  await writeFile(other, await readFile(original), { mode: 0o600 });
  await assert.rejects(
    readTaskOperationPlan(f.root, "other-operation"),
    /scope mismatch/u,
  );
});

it("preserves the expected effect and exact provider readback across journal restarts", async (t) => {
  const f = await fixture(t);
  const prepared = { ...f.record, effect: { task: "a".repeat(64) } };
  const verified = {
    ...prepared,
    phase: "verified" as const,
    taskId: "known",
    verifiedTaskSnapshot: "b".repeat(64),
  };
  await f.journal.withOwner(f.scope, async (session) => {
    await session.write(prepared);
    await session.write(verified);
  });
  for (const changed of [
    { ...verified, effect: { task: "c".repeat(64) } },
    { ...verified, verifiedTaskSnapshot: "d".repeat(64) },
  ]) {
    const restart = createFileTaskOperationJournal(f.root);
    await assert.rejects(
      restart.withOwner(f.scope, (session) => session.write(changed)),
      /identity changed/u,
    );
    assert.deepEqual(
      await restart.withOwner(f.scope, (session) => session.read()),
      verified,
    );
  }
});
