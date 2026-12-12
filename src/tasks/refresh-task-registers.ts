import { isDeepStrictEqual } from "node:util";

import { OperationalError } from "../operational-error.js";
import { mergeLiveTasks } from "./merge-live-tasks.js";
import { provisionedList } from "./provisioned-list.js";
import { taskExecutionSnapshot } from "./task-execution-plan.js";
import { taskFailure } from "./task-failure.js";
import { hasCode } from "./task-recovery-files.js";
import {
  ExpiredTaskSnapshot,
  type TaskRecoveryStore,
} from "./task-recovery-types.js";
import { taskRegisterGeneration } from "./task-refresh-receipt.js";
import type {
  ConfiguredModuleIdentity,
  LiveTask,
  TaskRefreshModuleReport,
  TaskRefreshReader,
  TaskRefreshReceiptStore,
  TaskRefreshReport,
  TaskRegister,
  TaskRegisterCounts,
  TaskRegisterEntry,
  TaskRegisterStore,
  TaskTargetIdentity,
  TaskTargetRefreshReport,
} from "./types.js";

export type TaskRefreshTarget = ConfiguredModuleIdentity &
  Omit<TaskRegisterTarget, "identity">;

export interface TaskRegisterTarget {
  identity: TaskTargetIdentity;
  registerStore: TaskRegisterStore;
  receiptStore?: TaskRefreshReceiptStore;
  recoveryStore?: TaskRecoveryStore;
  configBinding?: string;
}

export interface TaskRefreshSnapshot {
  report: TaskTargetRefreshReport;
  tasks: TaskRegisterEntry[];
}

export function moduleTaskRegisterTarget({
  semester,
  module,
  ...target
}: TaskRefreshTarget): TaskRegisterTarget {
  return {
    ...target,
    identity: { kind: "module", key: `${semester}/${module}`, title: module },
  };
}

export async function refreshTaskRegisters(input: {
  targets: TaskRefreshTarget[];
  reader: TaskRefreshReader;
}): Promise<TaskRefreshReport> {
  const modules: TaskRefreshModuleReport[] = [];
  for (const target of input.targets) {
    modules.push(await refreshTaskRegister(target, input.reader));
  }
  const staleCount = modules.filter(
    ({ freshness }) => freshness === "stale",
  ).length;
  return {
    schemaVersion: 1,
    command: "tasks refresh",
    outcome:
      staleCount === 0
        ? "refreshed"
        : staleCount === modules.length
          ? "stale"
          : "partially-refreshed",
    modules,
  };
}

export async function refreshTaskTargets(input: {
  targets: TaskRegisterTarget[];
  reader: TaskRefreshReader;
}): Promise<TaskTargetRefreshReport[]> {
  const reports: TaskTargetRefreshReport[] = [];
  for (const target of input.targets) {
    reports.push(await refreshTaskTarget(target, input.reader));
  }
  return reports;
}

export async function refreshTaskRegister(
  target: TaskRefreshTarget,
  reader: TaskRefreshReader,
): Promise<TaskRefreshModuleReport> {
  const refreshed = await refreshTaskTarget(
    moduleTaskRegisterTarget(target),
    reader,
  );
  const { target: _identity, failure, ...result } = refreshed;
  return {
    semester: target.semester,
    module: target.module,
    ...result,
    ...(failure === undefined ? {} : { failure }),
  };
}

export async function refreshTaskTarget(
  target: TaskRegisterTarget,
  reader: TaskRefreshReader,
): Promise<TaskTargetRefreshReport> {
  return (await refreshTaskTargetSnapshot(target, reader)).report;
}

async function ensureRecovery(
  target: TaskRegisterTarget,
  recovery: TaskRecoveryStore,
  register: TaskRegister,
  listId: string,
  live: LiveTask[],
  providerSnapshot: string,
  changed: boolean,
) {
  const previous = changed ? undefined : await target.receiptStore?.read();
  if (
    previous?.freshness === "fresh" &&
    previous.recoveryId &&
    previous.listId === listId &&
    isDeepStrictEqual(previous.target, target.identity) &&
    previous.configBinding === target.configBinding &&
    previous.providerSnapshot === providerSnapshot &&
    previous.generation === taskRegisterGeneration(register)
  ) {
    try {
      const saved = await recovery.read(previous.recoveryId);
      if (
        saved.reason === "refresh" &&
        saved.listId === listId &&
        isDeepStrictEqual(saved.target, target.identity) &&
        taskExecutionSnapshot(saved.live) === providerSnapshot
      )
        return saved.snapshotId;
    } catch (error) {
      if (!(error instanceof ExpiredTaskSnapshot) && !hasCode(error, "ENOENT"))
        throw error;
    }
  }
  return (
    await recovery.capture({
      target: target.identity,
      listId,
      register,
      live,
      reason: "refresh",
    })
  ).snapshotId;
}

export async function refreshTaskTargetSnapshot(
  target: TaskRegisterTarget,
  reader: TaskRefreshReader,
): Promise<TaskRefreshSnapshot> {
  let register: TaskRegister | undefined;
  let observedAt = new Date().toISOString();
  try {
    register = structuredClone(await target.registerStore.read());
    const bound = provisionedList(register, target.identity.title);
    const live = await observeLiveTaskList(reader, bound.listId);
    observedAt = new Date().toISOString();
    const providerSnapshot = taskExecutionSnapshot(live);
    const merged = mergeLiveTasks(bound.register, live);
    const changed = !isDeepStrictEqual(merged.register, bound.register);
    const recoveryId = target.recoveryStore
      ? await ensureRecovery(
          target,
          target.recoveryStore,
          bound.register,
          bound.listId,
          live,
          providerSnapshot,
          changed,
        )
      : undefined;
    if (changed) await target.registerStore.write(merged.register);
    const readback = structuredClone(await target.registerStore.read());
    if (readback !== undefined) register = readback;
    if (readback === undefined || !isDeepStrictEqual(readback, merged.register))
      throw new OperationalError(
        "operational-failure",
        "The Task register changed or disappeared during refresh readback; refresh again.",
      );
    const generation = taskRegisterGeneration(readback);
    const report: TaskTargetRefreshReport = {
      target: target.identity,
      freshness: "fresh",
      listId: bound.listId,
      counts: countRegister(readback),
      changes: merged.changes,
      generation,
      providerSnapshot,
      observedAt,
    };
    if (target.receiptStore !== undefined) {
      report.receipt = await target.receiptStore.record({
        schemaVersion: 1,
        target: target.identity,
        listId: bound.listId,
        observedAt,
        freshness: "fresh",
        ...(recoveryId ? { recoveryId } : {}),
        generation,
        providerSnapshot,
        ...(target.configBinding === undefined
          ? {}
          : { configBinding: target.configBinding }),
      });
    }
    return { report, tasks: readback.tasks };
  } catch (error) {
    const report: TaskTargetRefreshReport = {
      target: target.identity,
      freshness: "stale",
      listId: register?.listId ?? null,
      counts: countRegister(register),
      changes: { added: 0, updated: 0, cancelled: 0 },
      failure: taskFailure(
        error,
        "The Tasks pull or its verified receipt failed.",
      ),
    };
    if (target.receiptStore !== undefined) {
      try {
        report.receipt = await target.receiptStore.record({
          schemaVersion: 1,
          target: target.identity,
          listId: report.listId,
          observedAt,
          freshness: "stale",
          failure: report.failure as { code: string; message: string },
          ...(target.configBinding === undefined
            ? {}
            : { configBinding: target.configBinding }),
        });
      } catch {
        report.failure = {
          code: "operational-failure",
          message:
            (report.failure?.message ?? "Task refresh failed.") +
            " The private Task-refresh failure receipt could not be persisted.",
        };
      }
    }
    return { report, tasks: register?.tasks ?? [] };
  }
}

export async function observeLiveTaskList(
  reader: TaskRefreshReader,
  listId: string,
): Promise<LiveTask[]> {
  const tasks = await reader.listTasks({ listId });
  const ids = new Set<string>();
  if (
    !Array.isArray(tasks) ||
    tasks.some((task) => {
      if (
        typeof task !== "object" ||
        task === null ||
        typeof task.id !== "string" ||
        task.id === "" ||
        ids.has(task.id)
      )
        return true;
      ids.add(task.id);
      return false;
    })
  ) {
    throw new OperationalError(
      "operational-failure",
      "The Tasks pull received an invalid provider response.",
    );
  }
  return tasks;
}

function countRegister(register: TaskRegister | undefined): TaskRegisterCounts {
  const tasks = register?.tasks ?? [];
  return {
    tasks: tasks.length,
    open: tasks.filter(({ status }) => status === "open").length,
    completed: tasks.filter(({ status }) => status === "completed").length,
    cancelled: tasks.filter(({ status }) => status === "cancelled").length,
    unpushed: tasks.filter(({ taskId }) => taskId === undefined).length,
  };
}
