import { sha256 } from "../checksum.js";
import { OperationalError } from "../operational-error.js";
import type { TaskMutationReport } from "./configured-task-timing.js";
import { provisionedList } from "./provisioned-list.js";
import {
  observeLiveTaskList,
  type TaskRegisterTarget,
} from "./refresh-task-registers.js";
import {
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
  taskExecutionSnapshot,
} from "./task-execution-plan.js";
import type {
  TaskCreateReconciliation,
  TaskExecutionPlan,
  TaskExecutionReport,
} from "./task-execution-types.js";
import { taskRegisterGeneration } from "./task-refresh-receipt.js";
import {
  type TaskTiming,
  taskTimingDigest,
  taskTimingOperation,
} from "./task-timing.js";
import type { TaskOperation, TaskRefreshReader } from "./types.js";

export interface DirectTaskOptions {
  sourceOccurrenceId?: string;
  operationId?: string;
  timing?: TaskTiming;
  reconcileCreate?: TaskCreateReconciliation;
}

export type ApplyDirectTaskOperation = (input: {
  target: TaskRegisterTarget;
  operation: TaskOperation;
  options?: DirectTaskOptions;
  finalStudy?: {
    assessment: string;
    listId: string;
    providerSnapshot: string;
    registerGeneration: string;
  };
}) => Promise<TaskMutationReport>;

const policyVersion = "first-party-tasks-v1";

export function createDirectTaskOperation(port: {
  reader: TaskRefreshReader;
  readPlan(operationId: string): Promise<TaskExecutionPlan | undefined>;
  applyPlan(
    plan: TaskExecutionPlan,
    options: Pick<DirectTaskOptions, "timing" | "reconcileCreate"> & {
      expectedRegisterGeneration?: string;
    },
  ): Promise<TaskMutationReport>;
}): ApplyDirectTaskOperation {
  return async ({ target, operation: requested, options = {}, finalStudy }) => {
    const { timing, reconcileCreate } = options;
    const applyOptions = {
      ...(timing && { timing }),
      ...(reconcileCreate && { reconcileCreate }),
      ...(finalStudy && {
        expectedRegisterGeneration: finalStudy.registerGeneration,
      }),
    };
    const operation = taskTimingOperation(requested, timing);
    if (reconcileCreate && operation.name !== "create")
      throw new OperationalError(
        "invalid-arguments",
        "Creation evidence is only accepted for the original Task create.",
      );
    if (operation.name === "create") {
      if (!options.sourceOccurrenceId?.trim())
        throw new OperationalError(
          "invalid-arguments",
          "Supply source_occurrence_id for the exact work occurrence.",
        );
    }
    if (
      options.operationId !== undefined &&
      (!options.operationId.trim() ||
        options.operationId.length > 200 ||
        options.operationId.startsWith("direct:"))
    )
      throw new OperationalError(
        "invalid-arguments",
        "Use a caller-chosen operation_id for a fresh change, or repeat the original arguments to reconcile.",
      );

    const binding = await target.registerStore.read().then(
      (register) => provisionedList(register, target.identity.title),
      () => {
        throw new OperationalError(
          "operational-failure",
          "The selected Task register could not be read.",
        );
      },
    );
    const { register, listId } = binding;
    const candidate = parseTaskExecutionPlan({
      schemaVersion: 1,
      operationId: "direct-intent",
      target: target.identity,
      listId,
      expectedSnapshot: "0".repeat(64),
      operation,
      ...(options.sourceOccurrenceId === undefined
        ? {}
        : { sourceOccurrenceId: options.sourceOccurrenceId }),
      policyVersion,
    });
    const key =
      candidate.operation.name === "create"
        ? ["create", listId, candidate.sourceOccurrenceId]
        : options.operationId === undefined
          ? ["intent", candidate.operation]
          : ["request", candidate.operation.name, options.operationId];
    const operationId = `direct:${sha256(
      JSON.stringify([
        target.identity.kind,
        target.identity.key,
        finalStudy?.assessment ?? null,
        key,
      ]),
    )}`;
    candidate.operationId = operationId;
    const refusal = (
      code: string,
      outcome: "conflict" | "failed" = "conflict",
    ): TaskExecutionReport => ({
      schemaVersion: 1,
      operationId,
      outcome,
      taskId: null,
      registerFresh: false,
      code,
    });

    if (
      finalStudy !== undefined &&
      (finalStudy.listId !== listId ||
        finalStudy.registerGeneration !== taskRegisterGeneration(register))
    )
      return refusal("stale-final-selection");

    let persisted: TaskExecutionPlan | undefined;
    try {
      persisted = await port.readPlan(operationId);
    } catch {
      return refusal("journal-unavailable", "failed");
    }
    if (operation.name !== "create") {
      const rows = register.tasks.filter(
        ({ taskId }) => taskId === operation.taskId,
      );
      const [row] = rows;
      if (row === undefined) return refusal("unregistered-task");
      if (rows.length !== 1) return refusal("ambiguous-task");
      if (persisted === undefined && row.status === "cancelled")
        return refusal("task-cancelled");
      if (
        persisted === undefined &&
        row.status === "completed" &&
        operation.name !== "complete"
      )
        return refusal("task-completed");
    }
    if (persisted !== undefined) {
      candidate.expectedSnapshot = persisted.expectedSnapshot;
      if (persisted.createTimingDigest !== undefined)
        candidate.createTimingDigest = taskTimingDigest(timing);
      if (
        taskExecutionPlanDigest(persisted) !==
        taskExecutionPlanDigest(candidate)
      )
        return refusal("operation-id-reused");
      if (
        reconcileCreate &&
        persisted.createTimingDigest === undefined &&
        timing
      )
        return refusal("create-reconciliation-timing-unverified");
      return port.applyPlan(persisted, applyOptions);
    }
    if (reconcileCreate) return refusal("create-reconciliation-mismatch");
    if (candidate.operation.name === "create")
      candidate.createTimingDigest = taskTimingDigest(timing);
    try {
      candidate.expectedSnapshot =
        finalStudy?.providerSnapshot ??
        taskExecutionSnapshot(await observeLiveTaskList(port.reader, listId));
    } catch {
      return refusal("preflight-unavailable");
    }
    return port.applyPlan(candidate, applyOptions);
  };
}
