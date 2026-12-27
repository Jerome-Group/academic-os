import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import { resolveTasksConfig } from "../config/index.js";
import {
  acceptsFinalAttemptTask,
  acceptsFinalReviewTask,
  classifyFinalTask,
  parseFinalStudyRequest,
  readFinalPapers,
} from "../learning-materials/final-papers.js";
import { applyConfiguredTaskPlan } from "../tasks/configured-task-executor.js";
import {
  configuredResearchProjectTaskTarget,
  configuredTaskTarget,
} from "../tasks/configured-task-targets.js";
import { liveDoDate } from "../tasks/do-date.js";
import { createFileTaskLifecycleStore } from "../tasks/file-task-lifecycle-store.js";
import {
  createGoogleTaskListReader,
  createGoogleTaskRefreshReader,
  type TasksRequester,
} from "../tasks/google-tasks-client.js";
import {
  moduleTaskRegisterTarget,
  observeLiveTaskList,
} from "../tasks/refresh-task-registers.js";
import { taskExecutionSnapshot } from "../tasks/task-execution-plan.js";
import type {
  TaskCreateReconciliation,
  TaskExecutionPlan,
} from "../tasks/task-execution-types.js";
import {
  sameTaskProviderIdentity,
  type TaskProviderIdentity,
} from "../tasks/task-lifecycle.js";
import {
  readTaskCreationHistory,
  supersedeUnsentFinishPlan,
} from "../tasks/task-operation-journal-file.js";
import type {
  LiveTask,
  TaskRegister,
  TaskRegisterEntry,
} from "../tasks/types.js";
import { nativeDay } from "./clock-interval.js";
import { FinishProblem } from "./finish-problem.js";
import type { FinishTarget } from "./finish-target.js";
import type { Receipt } from "./journal.js";
import type { FinishIntent, Target } from "./request.js";
import {
  isClockContinuationOccurrence,
  type PlannedContinuation,
} from "./task-clock.js";

export type FinishTaskRequesters = {
  read: TasksRequester;
  write: TasksRequester;
};
type TaskReadback = {
  listId: string;
  taskId: string;
  title: string;
  status: "open" | "completed";
  doDate?: string;
  completedAt?: string;
};
const taskPageSize = 50;

function unavailable() {
  return new FinishProblem(
    "pending",
    "tasks-unavailable",
    "Restore read access to the configured Google Task list, then resume the same activity.",
  );
}

function listConflict() {
  return new FinishProblem(
    "conflict",
    "task-list-mismatch",
    "Reconcile the bound provider list ID with the target's Task register.",
  );
}

function observedStatus(task: LiveTask): "completed" | "open" {
  return task.status === "completed" ? "completed" : "open";
}

function mirrorMatches(row: TaskRegisterEntry, live: LiveTask) {
  return (
    row.title === (live.title ?? "") &&
    row.doDate === liveDoDate(live.due) &&
    (row.notes ?? "") === (live.notes ?? "")
  );
}

function mirrorsTaskList(
  rows: TaskRegisterEntry[],
  liveById: Map<string, LiveTask>,
) {
  const rowIds = new Set(rows.map(({ taskId }) => taskId));
  return (
    rowIds.size === rows.length &&
    rows.every((row) => {
      const task = liveById.get(row.taskId ?? "");
      return row.status === "cancelled"
        ? !task || task.deleted === true
        : task !== undefined &&
            !task.deleted &&
            mirrorMatches(row, task) &&
            observedStatus(task) === row.status;
    }) &&
    [...liveById.values()].every(
      (task) => task.deleted === true || rowIds.has(task.id),
    )
  );
}

function nativeProviderSnapshot(listId: string, task: LiveTask) {
  const status = observedStatus(task);
  const providerIdentity = sha256(
    JSON.stringify({
      listId,
      taskId: task.id,
      title: task.title ?? "",
      status,
      completedAt: (status === "completed" && task.completed) || undefined,
      notes: task.notes,
      deadline: task.deadline,
    }),
  );
  return {
    providerIdentity,
    providerVersion: sha256(
      JSON.stringify({
        providerIdentity,
        doDate: liveDoDate(task.due),
        etag: task.etag,
        updated: task.updated,
      }),
    ),
  };
}

function unavailableSurplus(receipt: Receipt): Receipt {
  return { ...receipt, surplusUnavailable: true };
}

export function configuredFinishTasks(
  target: Target,
  selected: FinishTarget,
  configPath: string,
  requesters?: FinishTaskRequesters,
) {
  const { config, stateRoot } = selected;
  const taskTarget =
    "module" in target
      ? moduleTaskRegisterTarget(configuredTaskTarget(config, target))
      : configuredResearchProjectTaskTarget(config, target.researchProject);

  async function readRegister() {
    try {
      return await taskTarget.registerStore.read();
    } catch {
      throw new FinishProblem(
        "pending",
        "task-register-unavailable",
        "Read or repair the configured Task register, then resume the same activity.",
      );
    }
  }

  async function identifyList(listId: string) {
    if (!config.tasks)
      throw new FinishProblem(
        "pending",
        "tasks-unconfigured",
        "Configure Google Tasks for this Academic OS instance, then resume the same activity.",
      );
    let credential: string;
    try {
      credential = resolveTasksConfig(config).credentials.scheduledRead;
    } catch {
      throw unavailable();
    }
    try {
      const lists = await createGoogleTaskListReader(
        credential,
        requesters?.read,
      ).listTaskLists();
      const matching = lists.filter(({ id }) => id === listId);
      const [bound] = matching;
      if (matching.length !== 1 || !bound) throw listConflict();
      return { credential, title: bound.title ?? taskTarget.identity.title };
    } catch (error) {
      if (error instanceof FinishProblem) throw error;
      throw unavailable();
    }
  }

  async function observe(listId: string) {
    const { credential, title } = await identifyList(listId);
    try {
      const reader = createGoogleTaskRefreshReader(
        credential,
        requesters?.read,
      );
      const live = await observeLiveTaskList(reader, listId);
      return { live, snapshot: taskExecutionSnapshot(live), title };
    } catch {
      throw unavailable();
    }
  }

  async function boundList(listId: string) {
    const register = await readRegister();
    if (!register?.listId)
      throw new FinishProblem(
        "pending",
        "task-list-unprovisioned",
        "Provision the selected target's Task list and verify its ID before resuming.",
      );
    if (register.listId !== listId) throw listConflict();
    return register;
  }

  const readLifecycle = () =>
    createFileTaskLifecycleStore({
      stateRoot,
      excludedRoots: [
        config.driveMount,
        fileURLToPath(new URL("../../../", import.meta.url)),
      ],
    }).read();

  async function requireLifecycle(
    link: TaskProviderIdentity,
    status: "open" | "completed",
    historicalRelease?: string,
  ) {
    try {
      const state = await readLifecycle();
      const entry = state.entries.find(
        (entry) =>
          entry.target.kind === taskTarget.identity.kind &&
          entry.target.key === taskTarget.identity.key &&
          entry.providers.some(
            ({ canonical, aliases }) =>
              sameTaskProviderIdentity(canonical, link) ||
              aliases.some(({ identity }) =>
                sameTaskProviderIdentity(identity, link),
              ),
          ),
      );
      if (historicalRelease !== undefined) {
        if (entry?.occurrenceId !== historicalRelease)
          throw new FinishProblem(
            "conflict",
            "native-clock-continuation-mismatch",
            "Use the same-list Task from the exact Finish continuation occurrence.",
          );
        return entry;
      }
      if (
        entry &&
        (!sameTaskProviderIdentity(
          entry.providers.at(-1)?.canonical ?? link,
          link,
        ) ||
          entry.disposition === "owner-dismissed" ||
          (entry.disposition === "completed" && status !== "completed"))
      )
        throw new FinishProblem(
          "conflict",
          "task-lifecycle-conflict",
          "Inspect the current occurrence and its canonical provider Task.",
        );
      return entry;
    } catch (error) {
      if (error instanceof FinishProblem) throw error;
      throw new FinishProblem(
        "pending",
        "task-lifecycle-unavailable",
        "Restore readable Task lifecycle evidence before resuming.",
      );
    }
  }

  async function requireExact(
    link: TaskProviderIdentity,
    register: TaskRegister,
    live: LiveTask[],
    allowObservedCompletion = false,
    historicalRelease?: string,
  ) {
    const matches = register.tasks.filter(
      ({ taskId }) => taskId === link.taskId,
    );
    const row = matches[0];
    const observed = live.find(({ id }) => id === link.taskId);
    if (
      matches.length !== 1 ||
      !row ||
      row.status === "cancelled" ||
      !observed ||
      observed.deleted ||
      (observed.hidden && observed.status !== "completed") ||
      observed.assignmentInfo ||
      observed.parent ||
      live.some(({ parent, deleted }) => parent === link.taskId && !deleted)
    )
      throw new FinishProblem(
        "conflict",
        "task-identity-conflict",
        "Inspect the selected Task's exact identity, visibility and ownership.",
      );
    const status = observedStatus(observed);
    if (
      !mirrorMatches(row, observed) ||
      (row.status !== status &&
        !(
          allowObservedCompletion &&
          status === "completed" &&
          row.status === "open"
        ))
    )
      throw new FinishProblem(
        "conflict",
        "stale-task-register",
        "Read the Tasks register through the provider and reconcile the selected Task before resuming.",
      );
    const occurrence = await requireLifecycle(link, status, historicalRelease);
    if (!isDeepStrictEqual(register, await boundList(link.listId)))
      throw new FinishProblem(
        "conflict",
        "stale-task-register",
        "Reinspect the register after the concurrent change.",
      );
    const readback: TaskReadback = {
      ...link,
      title: row.title,
      status,
      ...(row.doDate && { doDate: row.doDate }),
      ...(status === "completed" &&
        observed.completed && { completedAt: observed.completed }),
    };
    return { readback, row, observed, occurrence };
  }

  type ExactTask = Awaited<ReturnType<typeof requireExact>>;

  async function verifyEffect(
    receipt: Receipt,
    { readback, row, occurrence }: ExactTask,
    allowNativeDate: boolean,
  ) {
    if (isClockContinuationOccurrence(occurrence?.occurrenceId))
      throw new FinishProblem(
        "conflict",
        "native-clock-continuation-timing-owned-by-parent",
        "Use the original Finish activity for this continuation's effort and native time.",
      );
    const operation = receipt.taskPlan?.operation;
    if (
      (operation?.name === "complete" && readback.status !== "completed") ||
      (operation &&
        !allowNativeDate &&
        "doDate" in operation &&
        readback.doDate !== operation.doDate) ||
      (operation?.name === "create" && readback.title !== operation.title) ||
      (receipt.taskResult?.completedAt &&
        readback.completedAt !== receipt.taskResult.completedAt)
    )
      throw new FinishProblem(
        "conflict",
        "task-effect-drift",
        "Read the current Task and reconcile it with the recorded effect. Resume never resends a settled effect.",
      );
    if (
      receipt.intent.retirement &&
      (readback.status !== "completed" || !readback.completedAt)
    )
      throw retirementConflict();
    await requireFinalTaskBinding(
      selected.root,
      receipt.intent,
      row,
      operation?.name === "complete",
    );
    return readback;
  }

  async function verifyTask(
    receipt: Receipt,
    link: TaskProviderIdentity,
    allowNativeDate = false,
  ) {
    const register = await boundList(link.listId);
    const { live } = await observe(link.listId);
    return verifyEffect(
      receipt,
      await requireExact(link, register, live),
      allowNativeDate,
    );
  }

  const inspectionReads = new Map<string, ReturnType<typeof observe>>();
  function inspectList(listId: string) {
    const previous = inspectionReads.get(listId);
    if (previous) return previous;
    const read = observe(listId);
    inspectionReads.set(listId, read);
    return read;
  }

  async function surplusEvidence(listId: string) {
    const { identity } = taskTarget;
    const [lifecycle, history] = await Promise.all([
      readLifecycle(),
      readTaskCreationHistory(stateRoot, { target: identity, listId }),
    ]);
    const entries = new Map(
      lifecycle.entries
        .filter(
          ({ target }) =>
            target.kind === identity.kind && target.key === identity.key,
        )
        .map((entry) => [entry.occurrenceId, entry]),
    );
    const creates = new Map<string, typeof history>();
    for (const operation of history) {
      const key = operation.plan.sourceOccurrenceId;
      if (!key) continue;
      const saved = creates.get(key);
      if (saved) saved.push(operation);
      else creates.set(key, [operation]);
    }
    return function candidates(receipt: Receipt) {
      const unresolved =
        receipt.plannedSurplus?.flatMap<PlannedContinuation>(
          ({
            taskId: boundTaskId,
            binding,
            releasedPlacement,
            releasedProviderVersion,
            otherReleases,
            ...slot
          }) => {
            const operations = (creates.get(slot.occurrenceId) ?? []).filter(
              ({ phase }) =>
                phase !== "rejected" &&
                phase !== "superseded" &&
                phase !== "prepared",
            );
            const entry = entries.get(slot.occurrenceId);
            const identities =
              entry?.providers.flatMap(({ canonical, aliases }) => [
                canonical,
                ...aliases.map(({ identity }) => identity),
              ]) ?? [];
            const taskIds = new Set([
              ...(boundTaskId ? [boundTaskId] : []),
              ...(otherReleases?.map(({ taskId }) => taskId) ?? []),
              ...operations.flatMap(({ taskId }) => (taskId ? [taskId] : [])),
              ...identities.flatMap((identity) =>
                identity.listId === listId ? [identity.taskId] : [],
              ),
            ]);
            const needsIdentity =
              operations.some(({ taskId }) => taskId === null) ||
              identities.some((identity) => identity.listId !== listId) ||
              (entry !== undefined && taskIds.size === 0);
            return [
              ...(needsIdentity ? [slot] : []),
              ...[...taskIds].map((taskId) => {
                const alternate = otherReleases?.find(
                  (item) => item.taskId === taskId,
                )?.release;
                return {
                  ...slot,
                  taskId,
                  ...(taskId === boundTaskId && binding && { binding }),
                  ...(taskId === boundTaskId &&
                    releasedPlacement !== undefined && {
                      releasedPlacement,
                      releasedProviderVersion,
                    }),
                  ...(alternate && {
                    releasedPlacement: alternate.observed,
                    releasedProviderVersion: alternate.providerVersion,
                  }),
                };
              }),
            ];
          },
        ) ?? [];
      return unresolved;
    };
  }

  async function observeSurplus(listId: string, read: typeof observe) {
    const register = await boundList(listId);
    const { live } = await read(listId);
    if (!isDeepStrictEqual(register, await boundList(listId)))
      throw new FinishProblem(
        "conflict",
        "stale-task-register",
        "Reinspect the register after the concurrent change.",
      );
    const liveById = new Map(live.map((task) => [task.id, task]));
    const rows = new Map(register.tasks.map((row) => [row.taskId, row]));
    return function resolved(candidate: PlannedContinuation) {
      const { taskId, releasedPlacement, releasedProviderVersion } = candidate;
      if (taskId === undefined) return false;
      const row = rows.get(taskId);
      const observed = liveById.get(taskId);
      if (row?.status === "cancelled" && (!observed || observed.deleted))
        return true;
      const releasedDay = releasedPlacement
        ? nativeDay(releasedPlacement)
        : undefined;
      return Boolean(
        releasedPlacement !== undefined &&
          row &&
          observed &&
          !observed.deleted &&
          row.doDate === releasedDay &&
          row.status === observedStatus(observed) &&
          mirrorMatches(row, observed) &&
          nativeProviderSnapshot(listId, observed).providerVersion ===
            releasedProviderVersion,
      );
    };
  }

  function checkedSurplus(
    receipt: Receipt,
    candidates: PlannedContinuation[],
    resolved?: (candidate: PlannedContinuation) => boolean,
  ): Receipt {
    const unresolvedContinuations: PlannedContinuation[] = [];
    const releasedContinuations: PlannedContinuation[] = [];
    for (const candidate of candidates) {
      const { releasedProviderVersion: _version, ...coordinates } = candidate;
      if (!resolved?.(candidate)) unresolvedContinuations.push(coordinates);
      else if (_version !== undefined) releasedContinuations.push(coordinates);
    }
    return {
      ...receipt,
      unresolvedContinuations,
      releasedContinuations,
      ...(!resolved &&
        candidates.some(({ taskId }) => taskId !== undefined) && {
          surplusUnavailable: true,
        }),
    };
  }

  return {
    async inspect(prioritized: Set<string>, offset = 0, taskId?: string) {
      const register = await readRegister();
      const listId = register?.listId;
      let title = taskTarget.identity.title;
      const rows =
        register?.tasks.filter((row) => row.taskId !== undefined) ?? [];
      let liveById = new Map<string, LiveTask>();
      let freshness: "unprovisioned" | "register-only" | "fresh" | "stale" =
        listId === undefined ? "unprovisioned" : "register-only";
      let issue: string | undefined;
      if (listId !== undefined && config.tasks) {
        try {
          const { live, title: providerTitle } = await inspectList(listId);
          title = providerTitle;
          liveById = new Map(live.map((task) => [task.id, task]));
          freshness =
            mirrorsTaskList(rows, liveById) &&
            isDeepStrictEqual(register, await boundList(listId))
              ? "fresh"
              : "stale";
          if (freshness === "stale") issue = "stale-task-register";
        } catch (error) {
          if (error instanceof FinishProblem) issue = error.code;
          else throw error;
        }
      }
      const selectedRows =
        taskId === undefined
          ? [...rows].sort(
              (a, b) =>
                Number(prioritized.has(b.taskId ?? "")) -
                Number(prioritized.has(a.taskId ?? "")),
            )
          : rows.filter((row) => row.taskId === taskId);
      return {
        title,
        listId: listId ?? null,
        freshness,
        ...(issue && { issue }),
        count: rows.length,
        offset,
        limit: taskPageSize,
        entries: selectedRows
          .slice(offset, offset + taskPageSize)
          .map(({ taskId, title, status, doDate }) => {
            const live = liveById.get(taskId ?? "");
            return {
              taskId,
              title,
              status,
              ...(doDate && { doDate }),
              ...(live?.assignmentInfo && { assigned: true }),
              ...(live?.hidden && { hidden: true }),
            };
          }),
      };
    },

    async verifyRetirementBeforePublication(intent: FinishIntent) {
      const { retirement, task: link } = intent;
      if (!retirement || !link || !("taskId" in link))
        throw retirementConflict();
      if (retirement.action === "close-open" && !selected.active)
        throw new FinishProblem(
          "conflict",
          "inactive-task-target",
          "Only the active configured target can retire an outstanding Task.",
        );
      const register = await boundList(link.listId);
      const { live } = await observe(link.listId);
      if (
        !mirrorsTaskList(
          register.tasks.filter(({ taskId }) => taskId !== undefined),
          new Map(live.map((task) => [task.id, task])),
        )
      )
        throw retirementConflict();
      const { row, readback, occurrence } = await requireExact(
        link,
        register,
        live,
      );
      if (
        isClockContinuationOccurrence(occurrence?.occurrenceId) ||
        (retirement.action === "close-open"
          ? readback.status !== "open"
          : !readback.completedAt)
      )
        throw retirementConflict();
      await requireFinalTaskBinding(selected.root, intent, row, true);
    },

    async prepare(receipt: Receipt): Promise<TaskExecutionPlan> {
      const effect = receipt.intent.task;
      if (effect?.name !== "create" && effect?.name !== "complete")
        throw new Error("Expected a Task creation or completion.");
      if (!selected.active)
        throw new FinishProblem(
          "conflict",
          "inactive-task-target",
          "Retain historical coursework or track an exact existing Task for this inactive target.",
        );
      const { listId, ...operation } = effect;
      const register = await boundList(listId);
      const { live, snapshot } = await observe(listId);
      if ("taskId" in operation) {
        const { row } = await requireExact(
          { listId, taskId: operation.taskId },
          register,
          live,
          true,
        );
        await requireFinalTaskBinding(selected.root, receipt.intent, row, true);
      }
      const plan = {
        schemaVersion: 1 as const,
        operationId: operationId(receipt),
        target: taskTarget.identity,
        listId,
        expectedSnapshot: snapshot,
        policyVersion: "academic-finish-v1",
      };
      if (operation.name === "create") {
        const { sourceOccurrenceId, notes, provenance, ...create } = operation;
        return {
          ...plan,
          sourceOccurrenceId,
          operation: {
            ...create,
            ...(notes === undefined ? {} : { notes }),
            ...(provenance === undefined ? {} : { provenance }),
          },
        };
      }
      return {
        ...plan,
        operation: { name: "complete", taskId: operation.taskId },
      };
    },

    verify: verifyTask,

    async inspectPlannedSurplus() {
      try {
        const listId = (await readRegister())?.listId;
        if (!listId) return unavailableSurplus;
        const [candidates, disposition] = await Promise.all([
          surplusEvidence(listId),
          observeSurplus(listId, inspectList).catch(() => undefined),
        ]);
        return (receipt: Receipt) =>
          receipt.taskLink?.listId === listId
            ? checkedSurplus(receipt, candidates(receipt), disposition)
            : unavailableSurplus(receipt);
      } catch {
        return unavailableSurplus;
      }
    },

    async reconcilePlannedSurplus(receipt: Receipt): Promise<Receipt> {
      const listId = receipt.taskLink?.listId;
      if (!listId || !receipt.plannedSurplus?.length) return receipt;
      const candidates = (await surplusEvidence(listId))(receipt);
      const disposition = candidates.some(({ taskId }) => taskId !== undefined)
        ? await observeSurplus(listId, observe)
        : undefined;
      return checkedSurplus(receipt, candidates, disposition);
    },

    async nativeObservations(
      receipt: Receipt,
      coordinates: (
        | {
            taskId: string;
            occurrenceId?: string;
            historicalRelease?: undefined;
          }
        | { taskId: string; occurrenceId: string; historicalRelease: true }
      )[],
    ) {
      const listId = receipt.taskLink?.listId;
      if (!listId) throw listConflict();
      const register = await boundList(listId);
      const { live } = await observe(listId);
      const observations = await Promise.all(
        coordinates.map(async ({ taskId, occurrenceId, historicalRelease }) => {
          const link = { listId, taskId };
          const exact = await requireExact(
            link,
            register,
            live,
            false,
            historicalRelease ? occurrenceId : undefined,
          );
          const { readback, observed, occurrence } = exact;
          if (occurrenceId === undefined) {
            await verifyEffect(receipt, exact, true);
          } else if (occurrence?.occurrenceId !== occurrenceId) {
            throw new FinishProblem(
              "conflict",
              "native-clock-continuation-mismatch",
              "Use the same-list Task from the exact Finish continuation occurrence.",
            );
          }

          return {
            task: readback,
            ...nativeProviderSnapshot(listId, observed),
          };
        }),
      );
      return {
        observations,
        registerFresh: mirrorsTaskList(
          register.tasks.filter(({ taskId }) => taskId !== undefined),
          new Map(live.map((task) => [task.id, task])),
        ),
      };
    },

    retireUnsent(plan: TaskExecutionPlan, successor: string) {
      if (
        !selected.active ||
        !isDeepStrictEqual(plan.target, taskTarget.identity)
      )
        return Promise.resolve(false);
      return supersedeUnsentFinishPlan(stateRoot, plan, successor);
    },

    apply(
      plan: TaskExecutionPlan,
      intent: FinishIntent,
      beforeSend: () => Promise<string | undefined>,
      reconcileCreate?: TaskCreateReconciliation,
    ) {
      if (!selected.active)
        throw new FinishProblem(
          "conflict",
          "inactive-task-target",
          "Resume Task changes only for an active configured target.",
        );
      if (!isDeepStrictEqual(plan.target, taskTarget.identity))
        throw listConflict();
      return applyConfiguredTaskPlan({
        configPath,
        plan,
        executionMode: "evidenced",
        ...(reconcileCreate && { reconcileCreate }),
        ...(requesters && { requesters }),
        verifyAuthority: async () => {
          await identifyList(plan.listId);
          const blocked = await beforeSend();
          const { operation } = plan;
          if (
            blocked ||
            (!intent.retirement &&
              intent.kind !== "final-review" &&
              intent.record?.studyEvidence !== "attempted") ||
            operation.name !== "complete"
          )
            return blocked;
          try {
            const register = await boundList(plan.listId);
            const matches = register.tasks.filter(
              ({ taskId }) => taskId === operation.taskId,
            );
            const [row] = matches;
            if (matches.length !== 1 || !row || row.status === "cancelled")
              return "task-identity-conflict";
            await requireFinalTaskBinding(selected.root, intent, row, true);
          } catch (error) {
            if (error instanceof FinishProblem) return error.code;
            throw error;
          }
          return undefined;
        },
      });
    },
  };
}

export function operationId(receipt: Receipt) {
  return `finish:${receipt.digest}`;
}

function retirementConflict() {
  return new FinishProblem(
    "conflict",
    "retirement-task-mismatch",
    "Verify the exact registered paper, Task mode and requested retirement status against a fresh observation.",
  );
}

async function requireFinalTaskBinding(
  root: string,
  intent: FinishIntent,
  row: TaskRegisterEntry,
  completes: boolean,
) {
  const attempt = intent.record?.studyEvidence === "attempted";
  if (
    !("module" in intent.target) ||
    (!completes && !intent.retirement && !attempt)
  )
    return;
  if (
    !intent.retirement &&
    !attempt &&
    intent.kind !== "final-review" &&
    parseFinalStudyRequest(row.title).mode !== "review"
  )
    return;
  const mismatch = () =>
    intent.retirement
      ? retirementConflict()
      : new FinishProblem(
          "conflict",
          attempt
            ? "final-attempt-task-mismatch"
            : "final-review-task-mismatch",
          attempt
            ? "Select the exact Final Attempt Task for the issued questions in this completed record."
            : "Select the exact Final Review Task for the issued questions in this completed record.",
        );
  if (
    (!intent.retirement && !attempt && intent.kind !== "final-review") ||
    !intent.record
  )
    throw mismatch();
  const { sources, scope } = intent.record;
  const papers = await readFinalPapers(root, intent.target.module).catch(() => {
    throw mismatch();
  });
  const issued = papers.filter(({ questions }) =>
    sources.some(({ file }) => file === questions),
  );
  const [paper] = issued;
  if (!paper || issued.length !== 1) throw mismatch();
  const selection = classifyFinalTask(
    papers,
    paper,
    row.title,
    row.provenance?.assessment,
  );
  if (intent.retirement) {
    if (
      selection.match !== "matched" ||
      selection.mode !== intent.retirement.mode ||
      (row.provenance?.assessment !== undefined &&
        row.provenance.assessment !== paper.questions) ||
      !("target" in scope) ||
      scope.target !== paper.questions
    )
      throw mismatch();
    return;
  }
  if (
    !(attempt
      ? acceptsFinalAttemptTask(selection)
      : acceptsFinalReviewTask(
          selection,
          "target" in scope && scope.target === paper.questions,
        ))
  )
    throw mismatch();
}
