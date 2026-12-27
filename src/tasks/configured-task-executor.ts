import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { loadCohortTasksConfig } from "../commands/load-cohort-tasks-config.js";
import { resolveStateRoot } from "../config/index.js";
import { isClockContinuationOccurrence } from "../finish/task-clock.js";
import {
  configuredResearchProjectTaskTarget,
  configuredTaskTarget,
} from "./configured-task-targets.js";
import {
  createFileTaskLifecycleStore,
  type TaskLifecycleMutationSession,
} from "./file-task-lifecycle-store.js";
import {
  createGoogleTaskOperationWriter,
  createGoogleTaskRefreshReader,
  type TasksRequester,
} from "./google-tasks-client.js";
import { executeTaskPlan } from "./task-execution.js";
import { parseTaskExecutionPlan } from "./task-execution-plan.js";
import type {
  TaskCreateReconciliation,
  TaskExecutionChecks,
  TaskExecutionPlan,
  TaskExecutionReport,
} from "./task-execution-types.js";
import {
  sameTaskProviderIdentity,
  type TaskLifecycleEntry,
  taskLifecycleDecision,
} from "./task-lifecycle.js";
import {
  createFileTaskOperationJournal,
  findTaskCreationSource,
  readTaskCreationHistory,
  readTaskOperationPlan,
} from "./task-operation-journal-file.js";
import { taskRegisterGeneration } from "./task-refresh-receipt.js";

export function readConfiguredTaskPlan(stateRoot: string, operationId: string) {
  return readTaskOperationPlan(stateRoot, operationId);
}

export async function applyConfiguredTaskPlan(input: {
  configPath: string;
  plan: unknown;
  executionMode?: "evidenced";
  verifyAuthority?: () => Promise<string | undefined>;
  expectedRegisterGeneration?: string;
  retainTiming?: () => Promise<string | undefined>;
  authorizeContinuation?: () => Promise<string | undefined>;
  allowContinuationCompletion?: boolean;
  requestsClockChange?: boolean;
  reconcileOnly?: true;
  reconcileCreate?: TaskCreateReconciliation;
  requesters?: { read: TasksRequester; write: TasksRequester };
}): Promise<TaskExecutionReport & { continuation?: true }> {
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
  if (
    plan.operation.name === "create" &&
    isClockContinuationOccurrence(plan.sourceOccurrenceId) &&
    (input.authorizeContinuation === undefined ||
      plan.operation.doDate !== undefined)
  )
    return continuationConflict("native-clock-continuation-mismatch", null);

  const { config, tasks } = await loadCohortTasksConfig(input.configPath);
  const stateRoot = await resolveStateRoot(config);
  const target =
    plan.target.kind === "research-project"
      ? configuredResearchProjectTaskTarget(config, plan.target.key, {
          requireActive: true,
        })
      : moduleTarget();
  const lifecycle = createFileTaskLifecycleStore({
    stateRoot,
    excludedRoots: [
      config.driveMount,
      fileURLToPath(new URL("../../../", import.meta.url)),
    ],
  });
  let executed: TaskExecutionReport | undefined;
  try {
    return await lifecycle.withMutation(async (session) => {
      const knownCreation =
        plan.operation.name === "create"
          ? undefined
          : await findTaskCreationSource(stateRoot, {
              target: plan.target,
              listId: plan.listId,
              taskId: plan.operation.taskId,
            });
      const lifecycleChecks = await createTaskLifecycleExecutionChecks(
        session,
        plan,
        undefined,
        knownCreation?.sourceOccurrenceId,
      );
      const continuation = isClockContinuationOccurrence(
        lifecycleChecks.boundOccurrenceId,
      );
      const operation = plan.operation;
      if (
        continuation &&
        ((operation.name === "complete" &&
          !input.allowContinuationCompletion) ||
          (operation.name === "change" &&
            (input.requestsClockChange || operation.doDate !== undefined)))
      )
        return continuationConflict(
          "native-clock-continuation-timing-owned-by-parent",
          operation.taskId,
        );

      const retainTiming = continuation ? undefined : input.retainTiming;
      const expectedGeneration = input.expectedRegisterGeneration;
      const verifyEffectAuthority = async () => {
        if (expectedGeneration !== undefined) {
          const register = await target.registerStore.read();
          if (
            !register ||
            taskRegisterGeneration(register) !== expectedGeneration
          )
            return "stale-final-selection";
        }
        return (
          (await input.authorizeContinuation?.()) ??
          (await input.verifyAuthority?.()) ??
          (await retainTiming?.())
        );
      };

      executed = await executeTaskPlan({
        plan,
        target,
        ...(input.reconcileCreate && {
          reconcileCreate: input.reconcileCreate,
        }),
        ...(input.reconcileOnly && { reconcileOnly: true }),
        nativeDateChanges: true,
        journal: createFileTaskOperationJournal(stateRoot),
        reader: createGoogleTaskRefreshReader(
          tasks.credentials.scheduledRead,
          input.requesters?.read,
        ),
        writer: createGoogleTaskOperationWriter(
          tasks.credentials.interactiveWrite,
          input.requesters?.write,
        ),
        checks: {
          ...lifecycleChecks,
          beforeWrite: async (observed) =>
            (await input.authorizeContinuation?.()) ??
            (await lifecycleChecks.beforeWrite?.(observed)),
          beforeSend: verifyEffectAuthority,
          ...((retainTiming || expectedGeneration !== undefined) && {
            beforeReadback: verifyEffectAuthority,
          }),
          ...((input.verifyAuthority || input.reconcileCreate) && {
            beforeFinalize: async (taskId) => {
              const conflict =
                (await input.verifyAuthority?.()) ??
                (await lifecycleChecks.beforeFinalize?.(taskId));
              if (conflict || !input.reconcileCreate) return conflict;
              const related = await readTaskCreationHistory(stateRoot, {
                target: plan.target,
                listId: plan.listId,
              });
              if (
                related.some(
                  (entry) =>
                    entry.taskId === taskId &&
                    entry.plan.operationId !== plan.operationId,
                )
              )
                return "provider-already-bound";
            },
          }),
        },
        ...(input.executionMode === undefined
          ? {}
          : { executionMode: input.executionMode }),
      });
      return continuation && operation.name === "complete"
        ? { ...executed, continuation: true }
        : executed;
    });
  } catch {
    return executed === undefined
      ? {
          schemaVersion: 1,
          operationId: plan.operationId,
          outcome: "failed",
          taskId: null,
          registerFresh: false,
          code: "lifecycle-unavailable",
        }
      : {
          ...executed,
          outcome: "uncertain",
          registerFresh: false,
          code: "lifecycle-owner-failed",
        };
  }

  function continuationConflict(code: string, taskId: string | null) {
    return {
      schemaVersion: 1 as const,
      operationId: plan.operationId,
      outcome: "conflict" as const,
      taskId,
      registerFresh: false,
      code,
    };
  }

  function moduleTarget() {
    const parts = plan.target.key.split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1])
      throw new Error("The plan must name one configured module.");
    return {
      ...configuredTaskTarget(config, { semester: parts[0], module: parts[1] }),
      identity: {
        kind: "module" as const,
        key: plan.target.key,
        title: parts[1],
      },
    };
  }
}

export async function createTaskLifecycleExecutionChecks(
  session: TaskLifecycleMutationSession,
  plan: TaskExecutionPlan,
  now: () => string = () => new Date().toISOString(),
  knownSourceOccurrenceId?: string,
): Promise<TaskExecutionChecks & { boundOccurrenceId?: string }> {
  const state = await session.read();
  const entries = state.entries.filter(
    (entry) =>
      entry.target.kind === plan.target.kind &&
      entry.target.key === plan.target.key,
  );
  const provider =
    plan.operation.name === "create"
      ? undefined
      : { listId: plan.listId, taskId: plan.operation.taskId };
  const bound =
    provider === undefined
      ? undefined
      : entries.find((entry) =>
          entry.providers.some((binding) =>
            [
              binding.canonical,
              ...binding.aliases.map((alias) => alias.identity),
            ].some((identity) => sameTaskProviderIdentity(identity, provider)),
          ),
        );
  const boundOccurrenceId = bound?.occurrenceId ?? knownSourceOccurrenceId;
  const bindingConflict =
    (provider !== undefined &&
      ((isClockContinuationOccurrence(plan.sourceOccurrenceId) &&
        plan.sourceOccurrenceId !== bound?.occurrenceId) ||
        (isClockContinuationOccurrence(knownSourceOccurrenceId) &&
          bound === undefined))) ||
    (bound !== undefined &&
      knownSourceOccurrenceId !== undefined &&
      bound.occurrenceId !== knownSourceOccurrenceId) ||
    (plan.sourceOccurrenceId !== undefined &&
      boundOccurrenceId !== undefined &&
      plan.sourceOccurrenceId !== boundOccurrenceId);
  const occurrenceId =
    boundOccurrenceId ??
    plan.sourceOccurrenceId ??
    (provider
      ? `provider:${JSON.stringify([provider.listId, provider.taskId])}`
      : "");
  const previous =
    bound ?? entries.find((entry) => entry.occurrenceId === occurrenceId);
  function identityConflict(taskId?: string) {
    if (bindingConflict) return "source-occurrence-mismatch";
    const latest = previous?.providers.at(-1);
    if (provider === undefined) {
      if (
        taskId !== undefined &&
        entries.some(
          (entry) =>
            entry.occurrenceId !== occurrenceId &&
            entry.providers.some((binding) =>
              [
                binding.canonical,
                ...binding.aliases.map((alias) => alias.identity),
              ].some((identity) =>
                sameTaskProviderIdentity(identity, {
                  listId: plan.listId,
                  taskId,
                }),
              ),
            ),
        )
      )
        return "provider-already-bound";
      if (
        taskId !== undefined &&
        latest !== undefined &&
        !sameTaskProviderIdentity(latest.canonical, {
          listId: plan.listId,
          taskId,
        })
      )
        return "source-already-bound";
      return undefined;
    }
    if (
      latest === undefined ||
      sameTaskProviderIdentity(latest.canonical, provider)
    )
      return undefined;
    return latest.aliases.some((alias) =>
      sameTaskProviderIdentity(alias.identity, provider),
    )
      ? "alias-only-task"
      : "superseded-task";
  }

  const decision = taskLifecycleDecision(state, {
    target: plan.target,
    occurrenceId,
    ...(provider ? { provider } : {}),
  });
  const disposition =
    plan.operation.name === "complete"
      ? "completed"
      : plan.operation.name === "cancel"
        ? "owner-dismissed"
        : "active";
  return {
    ...(boundOccurrenceId && { boundOccurrenceId }),
    beforeWrite: async ({ live }) => {
      const identity = identityConflict();
      if (identity !== undefined) return identity;
      if (
        !decision.allowed &&
        !(
          decision.reason === "completed" &&
          plan.operation.name === "complete" &&
          live.some(
            (task) =>
              task.id === provider?.taskId && task.status === "completed",
          )
        )
      )
        return decision.reason;
      if (
        plan.operation.name === "create" &&
        (previous?.providers.length ?? 0) > 0
      )
        return "source-already-bound";
    },
    beforeFinalize: async (taskId) => {
      const identity = identityConflict(taskId);
      if (identity !== undefined) return identity;
      if (!decision.allowed && decision.reason !== disposition)
        return decision.reason;
    },
    afterApplied: async ({ taskId }) => {
      if (identityConflict(taskId) !== undefined)
        throw new Error(
          "Task provider identity conflicts with the selected occurrence.",
        );
      if (
        previous?.disposition === "completed" ||
        previous?.disposition === "owner-dismissed" ||
        previous?.evidenceRef === `operation:${plan.operationId}`
      )
        return;
      const canonical = { listId: plan.listId, taskId };
      const hasIdentity = previous?.providers.some((binding) =>
        [
          binding.canonical,
          ...binding.aliases.map((alias) => alias.identity),
        ].some((identity) => sameTaskProviderIdentity(identity, canonical)),
      );
      const entry: TaskLifecycleEntry = {
        target: { kind: plan.target.kind, key: plan.target.key },
        occurrenceId,
        source: previous?.source ?? {
          kind: "source-occurrence",
          id: occurrenceId,
        },
        disposition,
        recordedAt: now(),
        evidenceRef: `operation:${plan.operationId}`,
        providers: [
          ...(previous?.providers ?? []),
          ...(hasIdentity ? [] : [{ canonical, aliases: [] }]),
        ],
      };
      await session.record(entry);
      const observed = (await session.read()).entries.find(
        (item) =>
          item.target.kind === entry.target.kind &&
          item.target.key === entry.target.key &&
          item.occurrenceId === entry.occurrenceId,
      );
      if (!isDeepStrictEqual(entry, observed))
        throw new Error("Task lifecycle publication did not read back.");
    },
  };
}
