import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import { liveDoDate, liveDue } from "./do-date.js";
import { refreshTaskTargetSnapshot } from "./refresh-task-registers.js";
import {
  isPreparedTaskTimingReadback,
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
  taskExecutionSnapshot,
} from "./task-execution-plan.js";
import type {
  TaskExecutionInput,
  TaskExecutionPlan,
  TaskExecutionResult,
  TaskExpectedEffect,
  TaskOperationJournalRecord,
  TaskOperationJournalSession,
} from "./task-execution-types.js";
import {
  definitiveTaskProviderRejection,
  TaskReadbackConflictError,
} from "./task-failure.js";
import {
  TaskOperationOccurrenceError,
  TaskOperationOwnershipError,
} from "./task-operation-journal-file.js";
import type {
  LiveTask,
  LiveTaskFields,
  TaskOperation,
  TaskRegister,
  TaskRegisterEntry,
  TaskRegisterProvenance,
} from "./types.js";

export async function executeTaskPlan(
  input: TaskExecutionInput,
): Promise<TaskExecutionResult> {
  let plan: TaskExecutionPlan;
  try {
    plan = parseTaskExecutionPlan(input.plan);
  } catch {
    return {
      schemaVersion: 1,
      operationId: "invalid",
      outcome: "conflict",
      taskId: null,
      registerFresh: false,
      code: "invalid-plan",
    };
  }
  if (!isDeepStrictEqual(plan.target, input.target.identity))
    return result(plan, "conflict", null, "target-mismatch");
  let completed: TaskExecutionResult | undefined;
  try {
    return await input.journal.withOwner(
      {
        operationId: plan.operationId,
        listId: plan.listId,
        ...(plan.operation.name !== "create" ||
        plan.sourceOccurrenceId === undefined
          ? {}
          : {
              sourceOccurrence: {
                target: { kind: plan.target.kind, key: plan.target.key },
                id: plan.sourceOccurrenceId,
              },
            }),
      },
      async (session) => {
        completed = await executeOwned({ ...input, plan }, session);
        return completed;
      },
    );
  } catch (error) {
    if (completed !== undefined)
      return {
        ...completed,
        outcome: "uncertain",
        registerFresh: false,
        code: "owner-release-failed",
      };
    return result(
      plan,
      error instanceof TaskOperationOwnershipError ||
        error instanceof TaskOperationOccurrenceError
        ? "conflict"
        : "failed",
      null,
      error instanceof TaskOperationOwnershipError
        ? "owner-busy"
        : error instanceof TaskOperationOccurrenceError
          ? "source-occurrence-reserved"
          : "journal-unavailable",
    );
  }
}

async function executeOwned(
  input: TaskExecutionInput,
  session: TaskOperationJournalSession,
): Promise<TaskExecutionResult> {
  const { plan } = input;
  const record = await session.read();
  const digest = taskExecutionPlanDigest(plan);
  if (record !== undefined && record.planDigest !== digest)
    return result(plan, "conflict", record.taskId, "operation-id-reused");
  if (record?.phase === "superseded")
    return result(plan, "conflict", record.taskId, "operation-superseded");
  if (
    input.reconcileCreate &&
    (plan.operation.name !== "create" ||
      record?.taskId !== input.reconcileCreate.taskId ||
      record.reconciliationRef !== input.reconcileCreate.ownerRef)
  ) {
    if (
      record?.phase !== "uncertain" ||
      record.taskId !== null ||
      plan.operation.name !== "create" ||
      !record.effect
    )
      return result(plan, "conflict", null, "create-reconciliation-mismatch");
    return reconcileCreate(input, session, record);
  }
  if (record?.phase === "rejected")
    return result(plan, "failed", record.taskId, "provider-rejected");
  if (record?.phase === "applied" || record?.phase === "verified")
    return verifyAndFinish(input, session, record);
  if (
    record?.phase === "prepared" &&
    plan.operation.name === "create" &&
    record.taskId !== null
  )
    return verifyAndFinish(input, session, record);
  if (record?.phase === "uncertain") {
    if (record.taskId === null)
      return result(plan, "uncertain", null, "unknown-create-outcome");
    return verifyAndFinish(input, session, record);
  }
  if (
    plan.target.kind === "module" &&
    plan.operation.name === "complete" &&
    input.executionMode !== "evidenced"
  )
    return result(plan, "conflict", null, "module-completion-requires-direct");
  if (input.reconcileOnly)
    return record && isPreparedTaskTimingReadback(record)
      ? verifyAndFinish(input, session, record)
      : result(
          plan,
          "conflict",
          record?.taskId ?? null,
          "task-operation-unconfirmed",
        );
  return executeFirstSend(input, session, record, digest);
}

async function reconcileCreate(
  input: TaskExecutionInput,
  session: TaskOperationJournalSession,
  record: TaskOperationJournalRecord,
): Promise<TaskExecutionResult> {
  const { plan, reconcileCreate: evidence } = input;
  const store = input.target.recoveryStore;
  const refused = (code: string) => result(plan, "uncertain", null, code);
  if (!evidence || !store || !plan.sourceOccurrenceId)
    return refused("create-reconciliation-evidence-missing");
  const { taskId, ownerRef } = evidence;
  let observed: LiveTask | undefined;
  try {
    const id = await operationRecoveryId(input);
    if (!id) return refused("create-reconciliation-preimage-missing");
    const saved = await store.read(id);
    if (
      saved.operation?.phase !== "before-send" ||
      saved.operation.sourceOccurrenceId !== plan.sourceOccurrenceId ||
      taskExecutionSnapshot(saved.live) !== plan.expectedSnapshot ||
      saved.live.some((task) => task.id === taskId) ||
      saved.register.tasks.some((task) => task.taskId === taskId)
    )
      return refused("create-reconciliation-preimage-conflict");
    if (await input.checks?.beforeSend?.())
      return refused("create-reconciliation-authority-changed");
    if ((await input.target.registerStore.read())?.listId !== plan.listId)
      return refused("local-list-conflict");
    observed = await input.writer.readTask({ listId: plan.listId, taskId });
    if (!observed || !matches(record, taskId, observed))
      return refused("readback-conflict");
    const verifiedTaskSnapshot = taskExecutionSnapshot([observed]);
    const live = await input.reader.listTasks({ listId: plan.listId });
    const candidate = live.find((item) => item.id === taskId);
    if (
      !candidate ||
      hasHierarchy(candidate, live) ||
      taskExecutionSnapshot([candidate]) !== verifiedTaskSnapshot ||
      (await input.checks?.beforeFinalize?.(taskId))
    )
      return refused("create-reconciliation-provider-conflict");
    const verified: TaskOperationJournalRecord = {
      ...record,
      phase: "verified",
      taskId,
      verifiedTaskSnapshot,
      reconciliationRef: ownerRef,
    };
    await session.write(verified);
    return finish(input, session, verified, taskId, observed);
  } catch {
    return refused("create-reconciliation-unavailable");
  }
}

async function executeFirstSend(
  input: TaskExecutionInput,
  session: TaskOperationJournalSession,
  record: TaskOperationJournalRecord | undefined,
  digest: string,
): Promise<TaskExecutionResult> {
  const { plan } = input;
  let register: TaskRegister | undefined;
  let live: LiveTask[];
  let recoverySnapshotId: string | undefined;
  try {
    register = await input.target.registerStore.read();
    if (register?.listId !== plan.listId)
      return result(plan, "conflict", null, "list-mismatch");
    live = await input.reader.listTasks({ listId: plan.listId });
    if (taskExecutionSnapshot(live) !== plan.expectedSnapshot)
      return result(plan, "conflict", null, "stale-snapshot");
    const conflict = existingTaskConflict(plan, register, live);
    if (conflict !== undefined) return result(plan, "conflict", null, conflict);
    const checked = await input.checks?.beforeWrite?.(
      structuredClone({ plan, live, register }),
    );
    if (checked !== undefined) return result(plan, "conflict", null, checked);
    if (
      input.executionMode === "evidenced" &&
      input.target.recoveryStore === undefined
    )
      return result(plan, "conflict", null, "recovery-unavailable");
    try {
      recoverySnapshotId = await operationRecoveryId(input, register);
      if (recoverySnapshotId === undefined) {
        const recovery = await input.target.recoveryStore?.capture({
          target: plan.target,
          listId: plan.listId,
          register,
          live,
          reason: "before-operation",
          operation: {
            operationId: plan.operationId,
            planDigest: digest,
            phase: "before-send",
            taskId:
              plan.operation.name === "create" ? null : plan.operation.taskId,
            ...(plan.sourceOccurrenceId === undefined
              ? {}
              : { sourceOccurrenceId: plan.sourceOccurrenceId }),
          },
        });
        recoverySnapshotId = recovery?.snapshotId;
      }
    } catch {
      return result(plan, "conflict", null, "recovery-unavailable");
    }
    if (input.target.recoveryStore !== undefined) {
      if (recoverySnapshotId === undefined)
        return result(plan, "conflict", null, "recovery-unavailable");
      if (!isDeepStrictEqual(await input.target.registerStore.read(), register))
        return result(plan, "conflict", null, "register-changed-during-backup");
      live = await input.reader.listTasks({ listId: plan.listId });
      if (taskExecutionSnapshot(live) !== plan.expectedSnapshot)
        return result(plan, "conflict", null, "stale-snapshot");
    }
    if (recoverySnapshotId !== undefined)
      await input.target.recoveryStore?.retain(
        recoverySnapshotId,
        `operation:${plan.operationId}`,
      );
  } catch {
    return result(plan, "conflict", null, "preflight-unavailable");
  }
  const nativeDate =
    input.nativeDateChanges === true &&
    plan.operation.name === "change" &&
    plan.operation.doDate !== undefined;
  const effect = expectedEffect(plan.operation, register, live, nativeDate);
  if (record?.effect !== undefined && !isDeepStrictEqual(record.effect, effect))
    return result(plan, "conflict", record.taskId, "local-preflight-changed");
  record = {
    ...record,
    schemaVersion: 1,
    plan,
    planDigest: digest,
    phase: "prepared",
    taskId: plan.operation.name === "create" ? null : plan.operation.taskId,
    ...(effect === undefined ? {} : { effect }),
  };
  const readbackOnly = effect?.alreadyCompleted || effect?.localOnly;
  if (readbackOnly) {
    try {
      const blocked = await input.checks?.beforeReadback?.();
      if (blocked !== undefined)
        return result(plan, "conflict", record.taskId, blocked);
    } catch {
      return result(
        plan,
        "conflict",
        record.taskId,
        "readback-authority-unavailable",
      );
    }
  }
  try {
    await session.write(record);
  } catch {
    return result(plan, "failed", record.taskId, "journal-before-send-failed");
  }
  if (readbackOnly) return verifyAndFinish(input, session, record);
  try {
    const blocked = await input.checks?.beforeSend?.();
    if (blocked !== undefined)
      return result(plan, "conflict", record.taskId, blocked);
  } catch {
    return result(
      plan,
      "conflict",
      record.taskId,
      "send-authority-unavailable",
    );
  }
  try {
    record = { ...record, phase: "uncertain" };
    await session.write(record);
  } catch {
    return result(plan, "failed", record.taskId, "journal-before-send-failed");
  }
  try {
    const taskId = await send(input, nativeDate);
    record = { ...record, taskId };
  } catch (error) {
    if (definitiveTaskProviderRejection(error)) {
      try {
        await session.write({ ...record, phase: "rejected" });
        const recoveryId = await operationRecoveryId(input);
        if (recoveryId !== undefined)
          await input.target.recoveryStore?.release(
            recoveryId,
            `operation:${plan.operationId}`,
          );
      } catch {
        return result(
          plan,
          "uncertain",
          record.taskId,
          "journal-after-send-failed",
        );
      }
      return result(plan, "failed", record.taskId, "provider-rejected");
    }
    return result(plan, "uncertain", record.taskId, "provider-outcome-unknown");
  }
  try {
    await session.write(record);
  } catch {
    return result(
      plan,
      "uncertain",
      record.taskId,
      "journal-after-send-failed",
    );
  }
  return verifyAndFinish(input, session, record);
}

function existingTaskConflict(
  plan: TaskExecutionPlan,
  register: TaskRegister,
  live: LiveTask[],
): string | undefined {
  if (plan.operation.name === "create") return undefined;
  const id = plan.operation.taskId;
  const rows = register.tasks.filter((task) => task.taskId === id);
  const row = rows[0];
  const provider = live.find((task) => task.id === id);
  if (row === undefined) return "unregistered-task";
  if (rows.length !== 1) return "ambiguous-task";
  if (
    row.status === "cancelled" ||
    provider === undefined ||
    provider.deleted === true
  )
    return "task-cancelled";
  if (provider.assignmentInfo !== undefined) return "assigned-task";
  if (hasHierarchy(provider, live)) return "task-hierarchy";
  const observedCompletion =
    plan.operation.name === "complete" && provider.status === "completed";
  if (
    !observedCompletion &&
    (row.status === "completed" || provider.status === "completed")
  )
    return "task-completed";
  if (provider.hidden === true && !observedCompletion) return "hidden-task";
  if (
    row.title !== provider.title ||
    row.doDate !== liveDoDate(provider.due) ||
    (row.notes ?? "") !== (provider.notes ?? "")
  )
    return "register-provider-conflict";
  return undefined;
}

function hasHierarchy(task: LiveTask, live: readonly LiveTask[]): boolean {
  return (
    Boolean(task.parent) ||
    live.some((item) => item.parent === task.id && item.deleted !== true)
  );
}

function expectedEffect(
  operation: TaskOperation,
  register: TaskRegister,
  live: LiveTask[],
  nativeDate: boolean,
): TaskExpectedEffect | undefined {
  if (operation.name === "cancel") return undefined;
  const patch = fields(operation, nativeDate);
  if (operation.name === "create")
    return { task: effectDigest({ ...patch, id: "" }) };

  const before = live.find((task) => task.id === operation.taskId);
  if (before === undefined)
    throw new Error("The approved Task preimage is unavailable.");
  const task = effectDigest({ ...before, ...patch });
  if (operation.name === "complete" && before.status === "completed")
    return {
      task,
      alreadyCompleted: true,
      ...(before.completed === undefined
        ? {}
        : { unchangedCompletion: before.completed }),
    };
  if (operation.name === "change") {
    const prior = register.tasks.find((row) => row.taskId === operation.taskId);
    return {
      task,
      ...(task === effectDigest(before) ? { localOnly: true } : {}),
      ...(nativeDate ? { nativeDate: true } : {}),
      ...(operation.provenance === undefined
        ? {}
        : {
            previousProvenance: provenanceDigest(
              operation.provenance,
              prior?.provenance,
            ),
          }),
    };
  }
  return { task };
}

function effectDigest(task: LiveTask): string {
  return sha256(
    JSON.stringify([
      task.title ?? "",
      task.notes ?? "",
      liveDoDate(task.due) ?? null,
      task.deadline ?? null,
      task.status ?? "needsAction",
    ]),
  );
}

function provenanceDigest(
  expected: TaskRegisterProvenance,
  actual: TaskRegisterProvenance | undefined,
): string {
  return sha256(
    JSON.stringify(
      Object.keys(expected)
        .sort()
        .map((key) => Reflect.get(actual ?? {}, key) ?? null),
    ),
  );
}

async function send(
  input: TaskExecutionInput,
  nativeDate: boolean,
): Promise<string> {
  const { plan, writer } = input;
  const operation = plan.operation;
  if (operation.name === "create") {
    const created = await writer.createTask({
      listId: plan.listId,
      task: { title: operation.title, ...fields(operation) },
    });
    if (typeof created.id !== "string" || created.id === "")
      throw new Error("Provider returned no task identity.");
    return created.id;
  }
  if (operation.name === "cancel")
    await writer.deleteTask({ listId: plan.listId, taskId: operation.taskId });
  else
    await writer.patchTask({
      listId: plan.listId,
      taskId: operation.taskId,
      patch: fields(operation, nativeDate),
    });
  return operation.taskId;
}

async function verifyAndFinish(
  input: TaskExecutionInput,
  session: TaskOperationJournalSession,
  record: TaskOperationJournalRecord,
): Promise<TaskExecutionResult> {
  const { plan } = input;
  if (record.taskId === null)
    return result(plan, "uncertain", null, "unknown-create-outcome");
  let observed: LiveTask | undefined;
  try {
    if ((await input.target.registerStore.read())?.listId !== plan.listId)
      return result(plan, "uncertain", record.taskId, "local-list-conflict");
    observed = await input.writer.readTask({
      listId: plan.listId,
      taskId: record.taskId,
    });
  } catch (error) {
    return result(
      plan,
      "uncertain",
      record.taskId,
      error instanceof TaskReadbackConflictError
        ? "readback-conflict"
        : "readback-unavailable",
    );
  }
  let observedSnapshot: string | undefined;
  try {
    if (observed !== undefined)
      observedSnapshot = taskExecutionSnapshot([observed]);
    if (
      !matches(record, record.taskId, observed) ||
      (record.verifiedTaskSnapshot !== undefined &&
        record.verifiedTaskSnapshot !== observedSnapshot)
    )
      return result(plan, "uncertain", record.taskId, "readback-conflict");
  } catch {
    return result(plan, "uncertain", record.taskId, "readback-conflict");
  }
  const verified: TaskOperationJournalRecord = {
    ...record,
    phase: record.phase === "applied" ? "applied" : "verified",
    ...(plan.operation.name === "cancel" || observedSnapshot === undefined
      ? {}
      : { verifiedTaskSnapshot: observedSnapshot }),
  };
  try {
    if (!isDeepStrictEqual(record, verified)) await session.write(verified);
  } catch {
    return result(
      plan,
      "uncertain",
      record.taskId,
      "journal-verification-failed",
    );
  }
  return finish(input, session, verified, record.taskId, observed);
}

async function finish(
  input: TaskExecutionInput,
  session: TaskOperationJournalSession,
  record: TaskOperationJournalRecord,
  taskId: string,
  observed: LiveTask | undefined,
): Promise<TaskExecutionResult> {
  const { plan } = input;
  let live: LiveTask[] | undefined;
  let conflict: string | undefined;
  try {
    const checked = await input.checks?.beforeFinalize?.(taskId);
    if (checked !== undefined)
      return result(plan, "uncertain", taskId, checked);
  } catch {
    return result(plan, "uncertain", taskId, "lifecycle-unavailable");
  }
  const refreshed = await refreshTaskTargetSnapshot(
    input.target,
    input.reader,
    (register, snapshot) => {
      const task = snapshot.find((item) => item.id === taskId);
      if (
        register.listId !== plan.listId ||
        !matches(record, taskId, task) ||
        (task !== undefined &&
          task.deleted !== true &&
          (hasHierarchy(task, snapshot) ||
            taskExecutionSnapshot([task]) !== record.verifiedTaskSnapshot))
      ) {
        conflict = "final-snapshot-conflict";
        throw new Error(
          "The full Task list disagrees with the exact readback.",
        );
      }
      live = snapshot;
      return recoverProvenance(register, record, taskId);
    },
  );
  if (
    refreshed.report.freshness !== "fresh" ||
    live === undefined ||
    refreshed.report.providerSnapshot !== taskExecutionSnapshot(live)
  )
    return result(
      plan,
      "uncertain",
      taskId,
      conflict ?? "local-recording-unverified",
    );
  const register: TaskRegister = {
    listId: plan.listId,
    tasks: refreshed.tasks,
  };
  if (!matchesRegister(record, register, taskId, observed))
    return result(plan, "uncertain", taskId, "local-recording-unverified");
  try {
    if (record.phase !== "applied")
      await input.checks?.afterApplied?.(
        structuredClone({ plan, taskId, live }),
      );
  } catch {
    return result(plan, "uncertain", taskId, "lifecycle-recording-failed");
  }
  try {
    await input.target.recoveryStore?.capture({
      target: plan.target,
      listId: plan.listId,
      register,
      live,
      reason: "after-operation",
      operation: {
        operationId: plan.operationId,
        planDigest: record.planDigest,
        phase: "applied",
        taskId,
        ...(plan.sourceOccurrenceId === undefined
          ? {}
          : { sourceOccurrenceId: plan.sourceOccurrenceId }),
      },
    });
    await session.write({ ...record, phase: "applied" });
    const recoveryId = await operationRecoveryId(input);
    if (recoveryId !== undefined)
      await input.target.recoveryStore?.release(
        recoveryId,
        `operation:${plan.operationId}`,
      );
  } catch {
    return result(plan, "uncertain", taskId, "journal-completion-failed");
  }
  return {
    schemaVersion: 1,
    operationId: plan.operationId,
    outcome: "applied",
    taskId,
    registerFresh: true,
    register: refreshed.report,
    ...(record.effect?.alreadyCompleted ? { code: "already-completed" } : {}),
    ...(plan.operation.name === "complete" && observed?.completed !== undefined
      ? { completedAt: observed.completed }
      : {}),
  };
}

function recoverProvenance(
  register: TaskRegister,
  record: TaskOperationJournalRecord,
  taskId: string,
): TaskRegister {
  const { operation } = record.plan;
  const current = register.tasks.filter((task) => task.taskId === taskId);
  if (current.length > 1) throw new Error("Ambiguous Task register identity.");
  const row = current[0];
  if (row === undefined) {
    if (operation.name !== "create")
      throw new Error("The selected Task register identity is missing.");
    return {
      ...register,
      tasks: [
        ...register.tasks,
        {
          taskId,
          title: operation.title,
          status: "open",
          ...(operation.provenance === undefined
            ? {}
            : { provenance: operation.provenance }),
        },
      ],
    };
  }
  if (
    (row.status === "cancelled" && operation.name !== "cancel") ||
    (row.status === "completed" && operation.name !== "complete")
  )
    throw new Error(
      "The selected Task register entry has a contradictory terminal status.",
    );
  if (operation.name !== "create" && operation.name !== "change")
    return register;
  if (
    operation.provenance === undefined ||
    Object.keys(operation.provenance).length === 0
  )
    return register;
  const requested = provenanceDigest(
    operation.provenance,
    operation.provenance,
  );
  const currentDigest = provenanceDigest(operation.provenance, row.provenance);
  if (currentDigest === requested) return register;
  const canRecover =
    record.phase !== "applied" &&
    (operation.name === "change"
      ? currentDigest === record.effect?.previousProvenance
      : Object.keys(operation.provenance).every(
          (key) => Reflect.get(row.provenance ?? {}, key) === undefined,
        ));
  if (!canRecover) throw new Error("Local task provenance changed.");
  return {
    ...register,
    tasks: register.tasks.map((task) =>
      task.taskId === taskId
        ? {
            ...task,
            provenance: { ...task.provenance, ...operation.provenance },
          }
        : task,
    ),
  };
}

function matchesRegister(
  record: TaskOperationJournalRecord,
  register: TaskRegister,
  taskId: string,
  observed: LiveTask | undefined,
): boolean {
  const row: TaskRegisterEntry | undefined = register.tasks.find(
    (task) => task.taskId === taskId,
  );
  if (row === undefined) return false;
  const { operation } = record.plan;
  if (operation.name === "cancel") return row.status === "cancelled";
  return (
    observed !== undefined &&
    row.title === (observed.title ?? "") &&
    (row.notes ?? "") === (observed.notes ?? "") &&
    row.doDate === liveDoDate(observed.due) &&
    row.status === (operation.name === "complete" ? "completed" : "open") &&
    ((operation.name !== "create" && operation.name !== "change") ||
      Object.entries(operation.provenance ?? {}).every(
        ([key, value]) => Reflect.get(row.provenance ?? {}, key) === value,
      ))
  );
}

function fields(operation: TaskOperation, nativeDate = false): LiveTaskFields {
  if (operation.name === "complete") return { status: "completed" };
  if (operation.name === "cancel") return {};
  return {
    ...(operation.title === undefined ? {} : { title: operation.title }),
    ...(operation.notes === undefined ? {} : { notes: operation.notes }),
    ...(operation.doDate === undefined || nativeDate
      ? {}
      : { due: liveDue(operation.doDate) }),
  };
}

function matches(
  record: TaskOperationJournalRecord,
  taskId: string,
  live: LiveTask | undefined,
): boolean {
  const { operation } = record.plan;
  if (operation.name === "cancel")
    return live === undefined || (live.id === taskId && live.deleted === true);
  const expected = fields(operation, record.effect?.nativeDate);
  return (
    live !== undefined &&
    live.id === taskId &&
    live.deleted !== true &&
    live.assignmentInfo === undefined &&
    !live.parent &&
    (live.hidden !== true || record.effect?.alreadyCompleted === true) &&
    (live.status ?? "needsAction") === (expected.status ?? "needsAction") &&
    (expected.title === undefined || live.title === expected.title) &&
    (expected.notes === undefined || (live.notes ?? "") === expected.notes) &&
    (expected.due === undefined ||
      liveDoDate(live.due) === liveDoDate(expected.due)) &&
    (record.effect === undefined ||
      effectDigest(live) === record.effect.task) &&
    (!record.effect?.alreadyCompleted ||
      live.completed === record.effect.unchangedCompletion)
  );
}

function result(
  plan: TaskExecutionPlan,
  outcome: TaskExecutionResult["outcome"],
  taskId: string | null,
  code: string,
): TaskExecutionResult {
  return {
    schemaVersion: 1,
    operationId: plan.operationId,
    outcome,
    taskId,
    registerFresh: false,
    code,
  };
}

async function operationRecoveryId(
  input: TaskExecutionInput,
  expectedRegister?: TaskRegister,
): Promise<string | undefined> {
  const store = input.target.recoveryStore;
  if (store === undefined) return undefined;
  const matches = (await store.list(input.plan.target)).filter(
    (snapshot) =>
      snapshot.reason === "before-operation" &&
      snapshot.operation?.operationId === input.plan.operationId,
  );
  if (
    matches.length > 1 ||
    matches.some(
      (snapshot) =>
        snapshot.operation?.planDigest !== taskExecutionPlanDigest(input.plan),
    )
  )
    throw new Error("Conflicting Task operation recovery evidence.");
  const id = matches[0]?.snapshotId;
  if (id !== undefined) {
    const saved = await store.read(id);
    if (
      saved.listId !== input.plan.listId ||
      (expectedRegister !== undefined &&
        (taskExecutionSnapshot(saved.live) !== input.plan.expectedSnapshot ||
          !isDeepStrictEqual(saved.register, expectedRegister)))
    )
      throw new Error(
        "Task recovery preimage no longer agrees with the approved state.",
      );
  }
  return id;
}
