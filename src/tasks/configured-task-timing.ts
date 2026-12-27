import {
  type FinishReport,
  runConfiguredFinish,
  withConfiguredFinishContinuation,
} from "../finish/configured.js";
import { FinishProblem } from "../finish/finish-problem.js";
import {
  definitionSha256,
  type FinishTarget,
  resolveFinishTarget,
} from "../finish/finish-target.js";
import type { FinishTaskRequesters } from "../finish/finish-tasks.js";
import { inspectFinishJournal } from "../finish/journal.js";
import type { FinishIntent, FinishRequest, Target } from "../finish/request.js";
import { isClockContinuationOccurrence } from "../finish/task-clock.js";
import {
  readPendingTaskTimingHandoff,
  readReconciliationTaskOperation,
  retainTaskTimingHandoff,
  taskTimingActivity,
  taskTimingSession,
} from "../finish/task-timing-handoff.js";
import { OperationalError } from "../operational-error.js";
import { offeringCalendarDay } from "../routine/offering-calendar-day.js";
import { applyConfiguredTaskPlan } from "./configured-task-executor.js";
import {
  configuredResearchProjectTaskTarget,
  configuredTaskTarget,
} from "./configured-task-targets.js";
import {
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
} from "./task-execution-plan.js";
import type {
  TaskCreateReconciliation,
  TaskExecutionPlan,
  TaskExecutionReport,
} from "./task-execution-types.js";
import type { TaskProviderIdentity } from "./task-lifecycle.js";
import { readTaskOperationRecord } from "./task-operation-journal-file.js";
import {
  actualTaskDay,
  type TaskTiming,
  taskTimingDigest,
  taskTimingOperation,
} from "./task-timing.js";
import type { TaskTargetIdentity } from "./types.js";

export type TaskMutationReport = (
  | TaskExecutionReport
  | (Omit<TaskExecutionReport, "outcome"> & { outcome: "pending" })
) & {
  timing?: FinishReport;
  next?: string;
};

function scopeOf(target: TaskTargetIdentity): Target {
  if (target.kind === "research-project")
    return { researchProject: target.key };
  const [semester = "", module = ""] = target.key.split("/");
  return { semester, module };
}

function activityKind(title: string, target: Target): FinishIntent["kind"] {
  if (/\bfinal review\b/iu.test(title)) return "final-review";
  if (/\b(?:final|past paper|exam|quiz)\b/iu.test(title))
    return "past-assessment";
  if (/\bcheatsheet\b/iu.test(title)) return "cheatsheet";
  if (/\b(?:assignment|project report)\b/iu.test(title)) return "assignment";
  if ("researchProject" in target) {
    if (/\b(?:write|draft|manuscript)\b/iu.test(title))
      return "research-writing";
    if (/\b(?:exercise|problem)\b/iu.test(title)) return "research-exercises";
    if (/\b(?:rehearse|rehearsal)\b/iu.test(title)) return "research-rehearsal";
    return "research-learning";
  }
  if (/\btutorial\b/iu.test(title)) return "tutorial";
  if (/\b(?:lecture|reading)\b/iu.test(title)) return "lecture";
  return "miscellaneous";
}

async function timingContext(
  configPath: string,
  identity: TaskTargetIdentity,
  operationId: string,
  requesters?: FinishTaskRequesters,
) {
  const target = scopeOf(identity);
  const sessionId = taskTimingSession(target, operationId);
  const activityId = taskTimingActivity;
  const selected = await resolveFinishTarget(configPath, target);
  const view = await inspectFinishJournal(
    selected.stateRoot,
    target,
    sessionId,
  ).catch(() => {
    throw new FinishProblem(
      "pending",
      "finish-journal-unavailable",
      "Restore the private Finish ledger or retry after the current writer releases it.",
    );
  });
  const previous = view.recent.find(
    ({ intent }) => intent.activityId === activityId,
  );
  const coordinates = { target, sessionId, activityId };
  return {
    ...coordinates,
    selected,
    previous,
    resume: () =>
      runConfiguredFinish({
        configPath,
        request: { ...coordinates, action: "resume" },
        ...(requesters && { requesters }),
      }),
    submit: (request: FinishIntent) =>
      runConfiguredFinish({
        configPath,
        request,
        ...(requesters && { requesters }),
      }),
  };
}

function displayTitle(title: string) {
  return (
    title
      .replace(/\p{Cc}+/gu, " ")
      .trim()
      .slice(0, 512) || "Task"
  );
}

export async function reconcileRestoredTaskTiming(input: {
  configPath: string;
  target: TaskTargetIdentity;
  operationId: string;
  planDigest: string;
  task: TaskProviderIdentity;
  title: string;
  date: string;
  completed: boolean;
}): Promise<FinishReport> {
  const context = await timingContext(
    input.configPath,
    input.target,
    `restore:${input.operationId}`,
  );
  const { previous, target, sessionId, activityId, selected } = context;
  const evidenceRef = `restore:${input.planDigest}`;
  if (previous) {
    if (previous.intent.evidenceRef !== evidenceRef)
      throw new Error(
        "Restore clock identity conflicts with its previous intent.",
      );
    return context.resume();
  }
  const title = displayTitle(input.title);
  return context.submit({
    target,
    sessionId,
    activityId,
    evidenceRef,
    definitionSha256: await definitionSha256(selected),
    title,
    kind: activityKind(title, target),
    date: input.date,
    task: { ...input.task, name: "track" },
    ...(input.completed
      ? { action: "commit", actual: { kind: "unknown" } }
      : { action: "plan" }),
  });
}

function reportFor(
  result: TaskExecutionReport,
  timing: FinishReport,
): TaskMutationReport {
  const { outcome, issue, task } = timing;
  if (
    outcome === "applied" &&
    timing.clock?.state === "witnessed" &&
    task?.taskId === result.taskId
  ) {
    if (timing.taskRegisterFresh)
      return { ...result, outcome: "applied", registerFresh: true, timing };
    return {
      ...result,
      outcome: "uncertain",
      registerFresh: false,
      code: "local-recording-unverified",
      next: "Reconcile the full Task register with the provider, then retry the same operation.",
      timing,
    };
  }
  return {
    ...result,
    outcome: outcome === "conflict" ? "conflict" : "pending",
    code: issue?.code ?? "native-clock-pending",
    ...(issue && { next: issue.next }),
    timing,
  };
}

export async function applyConfiguredTaskMutation(input: {
  configPath: string;
  plan: unknown;
  timing?: TaskTiming;
  executionMode?: "evidenced";
  reconcileOnly?: true;
  expectedDefinitionDigest?: string;
  expectedRegisterGeneration?: string;
  requesters?: FinishTaskRequesters;
  reconcileCreate?: TaskCreateReconciliation;
}): Promise<TaskMutationReport> {
  let plan: TaskExecutionPlan;
  try {
    plan = parseTaskExecutionPlan(input.plan);
  } catch {
    return applyConfiguredTaskPlan(input);
  }
  const { operationId, listId } = plan;
  const { timing, configPath, reconcileCreate } = input;
  const operation = taskTimingOperation(plan.operation, timing);
  const execute = (
    checks?: Pick<
      Parameters<typeof applyConfiguredTaskPlan>[0],
      "verifyAuthority" | "retainTiming"
    >,
  ) =>
    applyConfiguredTaskPlan({
      ...input,
      plan,
      allowContinuationCompletion: timing === undefined,
      ...checks,
      requestsClockChange:
        operation.name === "change" && operation.doDate !== undefined,
    });
  if (operation.name === "cancel") return execute();

  const base = {
    schemaVersion: 1 as const,
    operationId,
    taskId: operation.name === "create" ? null : operation.taskId,
    registerFresh: false,
  };
  const timingDigest = taskTimingDigest(timing);
  if (
    plan.createTimingDigest !== undefined &&
    plan.createTimingDigest !== timingDigest
  )
    return { ...base, outcome: "conflict", code: "operation-id-reused" };
  const planDigest = taskExecutionPlanDigest(plan);
  const evidenceBase = `task:${planDigest}:`;
  const evidenceRef = `${evidenceBase}${timingDigest}`;
  let taskEffect: TaskExecutionReport | undefined;
  try {
    const occurrenceId = plan.sourceOccurrenceId;
    if (
      operation.name === "create" &&
      occurrenceId !== undefined &&
      isClockContinuationOccurrence(occurrenceId)
    ) {
      if (operation.doDate !== undefined || timing !== undefined)
        return {
          ...base,
          outcome: "conflict",
          code: "native-clock-continuation-timing-owned-by-parent",
        };
      return await withConfiguredFinishContinuation(
        {
          configPath,
          target: scopeOf(plan.target),
          listId,
          occurrenceId,
          ...(reconcileCreate && { reconcileSurplus: true }),
        },
        async (authority, reconcileOnly) => {
          const result = await applyConfiguredTaskPlan({
            ...input,
            plan,
            ...(reconcileOnly && { reconcileOnly }),
            authorizeContinuation:
              authority ?? (async () => "native-clock-continuation-mismatch"),
          });
          taskEffect = result;
          if (result.outcome !== "applied") return result;
          return {
            ...result,
            outcome: "pending",
            code: "native-clock-continuation-pending",
            next:
              authority && !reconcileOnly
                ? "Attach this exact Task ID to the parent Finish clock slot and verify both boundaries in the native editor."
                : "Preserve the verified Task ID. Reconcile the parent Finish clock before editing this Task.",
          };
        },
      );
    }

    const context = await timingContext(
      configPath,
      plan.target,
      operationId,
      input.requesters,
    );
    const { target, sessionId, activityId, selected, previous } = context;
    if (previous) {
      if (reconcileCreate) {
        const retained = await readTaskOperationRecord(
          selected.stateRoot,
          operationId,
        );
        if (
          operation.name !== "create" ||
          previous.taskLink?.taskId !== reconcileCreate.taskId ||
          retained?.planDigest !== planDigest ||
          retained.taskId !== reconcileCreate.taskId ||
          retained.reconciliationRef !== reconcileCreate.ownerRef
        )
          return {
            ...base,
            outcome: "conflict",
            code: "create-reconciliation-mismatch",
          };
      }
      const knownActual = timing?.actual;
      const fillsMissingActual =
        operation.name === "complete" &&
        previous.intent.actual?.kind === "unknown" &&
        previous.intent.evidenceRef.startsWith(evidenceBase) &&
        knownActual !== undefined &&
        knownActual.kind !== "unknown";
      if (previous.intent.evidenceRef !== evidenceRef && !fillsMissingActual)
        return { ...base, outcome: "conflict", code: "operation-id-reused" };
      const result = fillsMissingActual
        ? await context.submit({
            ...previous.intent,
            date: actualTaskDay(knownActual) ?? previous.intent.date,
            ...(timing?.kind && { kind: timing.kind }),
            actual: knownActual,
            evidenceRef,
            supersedes: previous.digest,
          })
        : await context.resume();
      return reportFor(
        {
          ...base,
          taskId: previous.taskLink?.taskId ?? base.taskId,
          outcome: "uncertain",
          registerFresh: result.taskRegisterFresh === true,
          ...(result.task?.completedAt && {
            completedAt: result.task.completedAt,
          }),
        },
        result,
      );
    }
    if (
      (operation.name === "change" && operation.doDate === undefined) ||
      (operation.name === "complete" &&
        input.executionMode === undefined &&
        plan.target.kind === "module" &&
        timing?.actual === undefined)
    ) {
      const { continuation: _continuation, ...result } = await execute();
      return result;
    }
    const retained = await readPendingTaskTimingHandoff(
      selected.stateRoot,
      target,
      sessionId,
    );
    if (
      retained &&
      (retained.operationId !== operationId ||
        retained.evidenceRef !== evidenceRef)
    )
      return { ...base, outcome: "conflict", code: "operation-id-reused" };
    const digest = await definitionSha256(selected);
    if (
      (retained && retained.definitionDigest !== digest) ||
      (input.expectedDefinitionDigest !== undefined &&
        input.expectedDefinitionDigest !== digest)
    )
      return { ...base, outcome: "conflict", code: "definition-changed" };
    let fallbackDate =
      retained?.fallbackDate ?? offeringCalendarDay(new Date());
    const { continuation, ...result } = await execute({
      verifyAuthority: async () =>
        (await definitionSha256(selected)) !== digest
          ? "definition-changed"
          : undefined,
      retainTiming: async () => {
        const saved = await retainTaskTimingHandoff(
          selected.stateRoot,
          target,
          {
            sessionId,
            operationId,
            planDigest,
            evidenceRef,
            definitionDigest: digest,
            fallbackDate,
            ...(timing && { timing }),
          },
        );
        if (!saved) return "operation-id-reused";
        fallbackDate = saved.fallbackDate;
      },
    });
    taskEffect = result;
    if (continuation) return result;
    if (
      taskEffect.outcome !== "applied" ||
      !taskEffect.registerFresh ||
      taskEffect.taskId === null
    )
      return taskEffect;

    const configured =
      "module" in target
        ? configuredTaskTarget(selected.config, target)
        : configuredResearchProjectTaskTarget(
            selected.config,
            target.researchProject,
          );
    const register = await configured.registerStore.read();
    const row = register?.tasks.find(
      ({ taskId }) => taskId === taskEffect?.taskId,
    );
    if (register?.listId !== listId || row === undefined)
      return {
        ...taskEffect,
        outcome: "uncertain",
        registerFresh: false,
        code: "local-recording-unverified",
      };

    const title = displayTitle(row.title);
    const date =
      (operation.name !== "complete" ? operation.doDate : undefined) ??
      actualTaskDay(timing?.actual) ??
      row.doDate ??
      fallbackDate;
    const common = {
      target,
      definitionSha256: digest,
      sessionId,
      activityId,
      evidenceRef,
      title,
      kind: timing?.kind ?? activityKind(title, target),
      date,
      ...(timing?.plan && { plan: timing.plan }),
      ...(timing?.workload !== undefined && { workload: timing.workload }),
    };
    const task = { listId, taskId: taskEffect.taskId };
    const request: FinishIntent =
      operation.name === "complete"
        ? {
            ...common,
            action: "commit",
            task: { ...task, name: "track" },
            actual: timing?.actual ?? { kind: "unknown" },
          }
        : {
            ...common,
            action: "plan",
            task:
              operation.name === "change" && operation.doDate !== undefined
                ? { ...task, name: "change", doDate: operation.doDate }
                : { ...task, name: "track" },
          };
    const report = await context.submit(request);
    return reportFor(taskEffect, report);
  } catch (error) {
    if (!taskEffect && error instanceof OperationalError) {
      if (error.code === "invalid-target") throw error;
      throw new OperationalError(
        error.code,
        error.code === "invalid-config" || error.code === "unsafe-state-root"
          ? "Check the cohort configuration, mounted academic folders and private state."
          : "Check the exact Task target and its mounted academic folder.",
      );
    }
    if (!taskEffect && error instanceof FinishProblem)
      return {
        ...base,
        outcome: error.outcome,
        code: error.code,
        next: error.next,
      };
    return {
      ...(taskEffect ?? base),
      outcome: "pending",
      code: "native-clock-reconciliation-unavailable",
      next: "Retry the original Task operation after checking the configured Definition, private Finish state and Task register.",
    };
  }
}

export async function resumePendingTaskTiming(
  configPath: string,
  selected: FinishTarget,
  request: Extract<FinishRequest, { action: "resume" }>,
  requesters?: FinishTaskRequesters,
): Promise<FinishReport | undefined> {
  if (
    request.activityId !== taskTimingActivity ||
    !/^task:[a-f0-9]{64}$/u.test(request.sessionId) ||
    !selected.writable
  )
    return;
  const { target, sessionId, reconcileCreate } = request;
  const report = {
    schemaVersion: 1 as const,
    command: "finish" as const,
    target,
    outcome: "pending" as const,
  };
  try {
    const handoff = await readPendingTaskTimingHandoff(
      selected.stateRoot,
      target,
      sessionId,
    );
    if (!handoff) return;
    const definition = await definitionSha256(selected);
    if (handoff.definitionDigest !== definition)
      return {
        ...report,
        outcome: "conflict",
        issue: {
          code: "definition-changed",
          next: "The Definition changed since the authorized Task operation. Verify the original work scope before recovering its timing.",
        },
      };
    const record = await readReconciliationTaskOperation(
      selected.stateRoot,
      target,
      handoff,
    );
    if (!record)
      return {
        ...report,
        issue: {
          code: "task-operation-unconfirmed",
          next: "No recoverable Task effect is recorded. Verify the original Task request before attempting a new write.",
        },
      };
    if (reconcileCreate && reconcileCreate.digest !== record.planDigest)
      return {
        ...report,
        outcome: "conflict",
        issue: {
          code: "create-reconciliation-mismatch",
          next: "Use the exact pending operation digest and the owner-confirmed Task ID.",
        },
      };
    const result = await applyConfiguredTaskMutation({
      configPath,
      plan: record.plan,
      ...(handoff.timing && { timing: handoff.timing }),
      executionMode: "evidenced",
      reconcileOnly: true,
      expectedDefinitionDigest: handoff.definitionDigest,
      ...(requesters && { requesters }),
      ...(reconcileCreate && {
        reconcileCreate: {
          taskId: reconcileCreate.taskId,
          ownerRef: reconcileCreate.ownerRef,
        },
      }),
    });
    if (result.timing) return result.timing;
    return {
      ...report,
      issue: {
        code: result.code ?? "native-clock-reconciliation-unavailable",
        next:
          result.code === "unknown-create-outcome"
            ? "Supply the owner-confirmed Task ID and exact pending plan digest via reconcileCreate. This reconciles by readback."
            : "Verify the exact Task and retry these Finish coordinates. Preserve its current status and native clock.",
      },
    };
  } catch {
    return {
      ...report,
      issue: {
        code: "native-clock-reconciliation-unavailable",
        next: "Verify the private Task operation and Finish journals, then retry these Finish coordinates.",
      },
    };
  }
}
