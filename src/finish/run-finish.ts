import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import {
  isNamedFinal,
  parseFinalQuestionsPath,
} from "../contract/final-paper-identity.js";
import { withResearchProjectRecordOwner } from "../mounted/research-project-record-owner.js";
import { OperationalError } from "../operational-error.js";
import { FinishProblem } from "./finish-problem.js";
import {
  definitionSha256,
  type FinishTarget,
  latestPriorRecord,
  type PriorRecord,
  resolveFinishTarget,
} from "./finish-target.js";
import { type configuredFinishTasks, operationId } from "./finish-tasks.js";
import {
  inspectFinishJournal,
  type JournalInspection,
  type Receipt,
  withFinishJournal,
} from "./journal.js";
import { recordText } from "./record-evidence.js";
import { hasRecordAllocation } from "./record-state.js";
import { publishRecord } from "./records.js";
import {
  type BoundFinishRequest,
  intentDigest,
  type Target,
} from "./request.js";
import {
  applyClock,
  clockPending,
  summarizeClock,
  verifyClockReceipt,
} from "./task-clock.js";
import { taskTimingRecoveryHandles } from "./task-timing-handoff.js";

type TaskPort = ReturnType<typeof configuredFinishTasks>;
type Issue = Pick<FinishProblem, "code" | "next" | "replacementObservation">;

export type FinishReport = {
  schemaVersion: 1;
  command: "finish";
  target: Target;
  outcome: "inspected" | "applied" | "pending" | "conflict";
  definitionSha256?: string;
  receipt?: ReturnType<typeof summarizeReceipt>;
  recent?: ReturnType<typeof summarizeReceipt>[];
  pending?: ReturnType<typeof summarizeReceipt>[];
  latestRecord?: PriorRecord;
  pendingTaskOperations?: Awaited<ReturnType<typeof taskTimingRecoveryHandles>>;
  nextTaskOperationOffset?: number;
  page?: {
    recentCount: number;
    recentOffset: number;
    pendingCount: number;
    pendingOffset: number;
  };
  tasks?: Awaited<ReturnType<TaskPort["inspect"]>>;
  task?: Awaited<ReturnType<TaskPort["verify"]>>;
  taskRegisterFresh?: boolean;
  effort?: ReturnType<typeof summarizeEffort>["effort"];
  globalEffort?: ReturnType<typeof summarizeEffort>["globalEffort"];
  effortDetails?: ReturnType<typeof summarizeEffort>["effortDetails"];
  globalEffortDetails?: ReturnType<
    typeof summarizeEffort
  >["globalEffortDetails"];
  clock?: NonNullable<ReturnType<typeof summarizeClock>>;
  issue?: Issue;
  observations?: Issue[];
  forecast?: NonNullable<JournalInspection["forecast"]>;
};

function summarizeReceipt(receipt: Receipt, clockHistoryOnly = false) {
  const {
    intent,
    digest,
    revision,
    phase,
    plan,
    taskLink,
    taskPlan,
    taskResult,
    record,
  } = receipt;
  const clock = summarizeClock(
    receipt,
    receipt.clockSlots,
    undefined,
    clockHistoryOnly,
  );
  const scope = intent.record?.scope;
  const recordCursor =
    scope &&
    ("meeting" in scope
      ? { area: scope.area, meeting: scope.meeting, unit: scope.unit }
      : scope.target && { area: scope.area, target: scope.target });
  const taskId = taskLink?.taskId ?? intent.record?.openTask?.taskId;
  const observedPlan =
    clock?.grade === "planned" && clock.state === "witnessed"
      ? clock.slots.flatMap((slot) => (slot.interval ? [slot.interval] : []))
      : [];
  return {
    ...(clock && { clock }),
    sessionId: intent.sessionId,
    activityId: intent.activityId,
    title: intent.title,
    action: intent.action,
    date: intent.date,
    kind: intent.kind,
    ...(intent.retirement && {
      retirement: {
        action: intent.retirement.action,
        mode: intent.retirement.mode,
        studyEvidence: intent.retirement.studyEvidence,
      },
    }),
    digest,
    revision,
    phase,
    ...(observedPlan.length
      ? {
          plan: {
            kind: "intervals" as const,
            intervals: observedPlan,
            ...(plan?.kind === "intervals" &&
              plan.basis && { basis: plan.basis }),
          },
        }
      : plan && { plan }),
    ...(observedPlan.length && plan?.kind === "minutes"
      ? { initialPlan: plan }
      : {}),
    ...(intent.action === "commit" && {
      actualKind: intent.actual?.kind ?? "unknown",
    }),
    ...(taskLink && { taskLink }),
    ...(taskPlan && { taskOperationId: taskPlan.operationId }),
    ...(taskResult && { taskSettled: true }),
    ...(intent.record && {
      status: intent.record.status,
      ...(intent.record.priorRecordSha256 && {
        priorRecordSha256: intent.record.priorRecordSha256,
      }),
      next: intent.record.next,
    }),
    ...(record && { record }),
    ...(record &&
      recordCursor && {
        selection: { recordCursor, ...(taskId && { taskId }) },
      }),
  };
}

function asIssue(problem: FinishProblem): Issue {
  return {
    code: problem.code,
    next: problem.next,
    ...(problem.replacementObservation && {
      replacementObservation: problem.replacementObservation,
    }),
  };
}

function definitionChanged() {
  return new FinishProblem(
    "conflict",
    "definition-changed",
    "The selected Definition changed. Inspect the current authority before making a new claim.",
  );
}

function journalUnavailable() {
  return new FinishProblem(
    "pending",
    "finish-journal-unavailable",
    "Restore the private Finish ledger or retry after the current writer releases it.",
  );
}

function effortTotals({
  plannedMinutes,
  measuredMinutes,
  reportedMinutes,
  estimatedMinutes,
  unknownCount,
}: JournalInspection["effort"]) {
  return {
    plannedMinutes,
    measuredMinutes,
    reportedMinutes,
    estimatedMinutes,
    unknownCount,
  };
}

function summarizeEffort({
  effort,
  effortDetails,
  globalEffort,
  globalEffortDetails,
}: JournalInspection) {
  return {
    effort: {
      ...effortTotals(effort),
      intervals: effort.intervals.map(
        ({ activityId, kind, start, end, timezone }) => ({
          activityId,
          kind,
          start,
          end,
          timezone,
        }),
      ),
      unplaced: effort.unplaced.map(
        ({ activityId, kind, date, timezone, minutes }) => ({
          activityId,
          kind,
          date,
          timezone,
          minutes,
        }),
      ),
      ambiguities: effort.ambiguities.map(({ reason, claim }) => ({
        reason,
        activityId: claim.activityId,
        kind: claim.kind,
      })),
    },
    effortDetails,
    globalEffort: effortTotals(globalEffort),
    globalEffortDetails,
  };
}

export async function runFinish(
  request: BoundFinishRequest,
  selected: FinishTarget,
  configPath: string,
  tasks: TaskPort,
  expectedDefinition?: string,
): Promise<FinishReport> {
  const report: FinishReport = {
    schemaVersion: 1,
    command: "finish",
    target: request.target,
    outcome: request.action === "inspect" ? "inspected" : "applied",
  };
  let current: Receipt | undefined;
  try {
    const definition = await definitionSha256(selected);
    if (expectedDefinition && expectedDefinition !== definition)
      throw new FinishProblem(
        "conflict",
        "definition-changed",
        "Reconcile the selected workspace Definition with the configured copy before inspecting this activity.",
      );
    report.definitionSha256 = definition;
    if (request.action === "inspect") {
      const view = await inspectFinishJournal(
        selected.stateRoot,
        request.target,
        request.sessionId,
        {
          includeRecordClaims: true,
          inspectSurplus: tasks.inspectPlannedSurplus,
          taskOperationOffset: request.taskOperationOffset ?? 0,
          ...(request.recentOffset === undefined
            ? {}
            : { recentOffset: request.recentOffset }),
          ...(request.forecast && { forecast: request.forecast }),
          ...(request.pendingOffset === undefined
            ? {}
            : { pendingOffset: request.pendingOffset }),
        },
      ).catch(() => {
        throw journalUnavailable();
      });
      Object.assign(report, summarizeEffort(view));
      if (view.forecast) report.forecast = view.forecast;
      report.recent = view.recent.map((receipt) => summarizeReceipt(receipt));
      report.pending = view.pending.map((receipt) => summarizeReceipt(receipt));
      report.page = {
        recentCount: view.recentCount,
        recentOffset: request.recentOffset ?? 0,
        pendingCount: view.pendingCount,
        pendingOffset: request.pendingOffset ?? 0,
      };
      const observations: Issue[] = [];
      if (view.surplusUnavailable)
        observations.push({
          code: "native-clock-surplus-unavailable",
          next: "Restore the configured Task register, provider read access and local Task history. Inspect again before acting on a surplus placement.",
        });
      await Promise.all([
        view.taskTimingHandoffs &&
          taskTimingRecoveryHandles(
            selected.stateRoot,
            request.target,
            view.taskTimingHandoffs.handles,
          ).then(
            (operations) => {
              report.pendingTaskOperations = operations;
              const next = view.taskTimingHandoffs?.nextOffset;
              if (next !== undefined) report.nextTaskOperationOffset = next;
            },
            () => {
              observations.push({
                code: "task-timing-discovery-unavailable",
                next: "Verify the private Task operation journal before attempting to recover timing.",
              });
            },
          ),
        latestPriorRecord(
          selected.root,
          request.target,
          view.recordClaims,
          request.recordCursor,
          request.sessionId,
        ).then(
          (prior) => {
            if (!prior) return;
            report.latestRecord = prior;
            if (!view.recordClaims.has(prior.path))
              observations.push({
                code: "prior-record-legacy",
                next: "Verify the legacy record’s scope and sources before using its cursor.",
              });
          },
          (error: unknown) => {
            observations.push(
              error instanceof FinishProblem
                ? asIssue(error)
                : {
                    code: "prior-record-unavailable",
                    next: "Read the current numbered records in the selected academic folder.",
                  },
            );
          },
        ),
        tasks
          .inspect(
            new Set(
              [...view.pending, ...view.recent].flatMap(({ taskLink }) =>
                taskLink ? [taskLink.taskId] : [],
              ),
            ),
            request.taskOffset,
            request.taskId,
          )
          .then(
            (observed) => {
              report.tasks = observed;
            },
            (error: unknown) => {
              if (!(error instanceof FinishProblem)) throw error;
              observations.push(asIssue(error));
            },
          ),
      ]);
      if (observations.length > 0)
        report.observations = observations.sort((left, right) =>
          left.code.localeCompare(right.code),
        );
      return report;
    }

    if (
      (request.action === "plan" || request.action === "commit") &&
      report.definitionSha256 !== request.definitionSha256
    )
      throw definitionChanged();

    if (!selected.writable)
      throw new FinishProblem(
        "conflict",
        "inactive-research-project",
        "Inspect existing records for this read-only Research project.",
      );

    try {
      await withFinishJournal(selected.stateRoot, async (journal) => {
        const previous = journal.get(
          request.target,
          request.sessionId,
          request.activityId,
        );
        const intent =
          request.action === "resume" || request.action === "clock"
            ? previous?.intent
            : request;
        if (!intent)
          throw new FinishProblem(
            "conflict",
            "unknown-activity",
            "Inspect pending activities and resume with the exact session and activity IDs.",
          );
        current = previous;

        if (intent.retirement && request.action === "clock")
          throw new FinishProblem(
            "conflict",
            "retirement-has-no-native-clock",
            "Use the original work or placement receipt for native clock recovery.",
          );
        if (
          request.action === "commit" &&
          !intent.retirement &&
          intent.task?.name === "complete" &&
          previous?.digest !== intentDigest(intent)
        ) {
          if (
            intent.kind === "final-review" &&
            intent.record?.studyEvidence !== "reviewed"
          )
            throw new FinishProblem(
              "conflict",
              "final-review-evidence-required",
              "Explicitly record a finished review or use owner-authorized administrative retirement.",
            );
          if (
            intent.kind === "past-assessment" &&
            "module" in intent.target &&
            intent.record?.scope.area === "40 Past Papers" &&
            intent.record.studyEvidence !== "attempted"
          ) {
            const { module } = intent.target;
            const target = intent.record.scope.target ?? intent.title;
            if (
              [target, ...intent.record.sources.map(({ file }) => file)].some(
                (file) => parseFinalQuestionsPath(file)?.codes[0] === module,
              ) ||
              (target.toUpperCase().startsWith(`${module} `) &&
                isNamedFinal(target))
            )
              throw new FinishProblem(
                "conflict",
                "final-attempt-evidence-required",
                "Explicitly record a finished attempt with its artifact or use owner-authorized administrative retirement.",
              );
          }
        }
        const definition = intent.definitionSha256;
        async function assertAuthority(recheckConfig = false) {
          if (recheckConfig) {
            const observed = await resolveFinishTarget(
              configPath,
              request.target,
            );
            if (
              observed.root !== selected.root ||
              observed.stateRoot !== selected.stateRoot ||
              observed.active !== selected.active ||
              observed.writable !== selected.writable ||
              !isDeepStrictEqual(observed.config.tasks, selected.config.tasks)
            )
              throw new FinishProblem(
                "conflict",
                "target-configuration-changed",
                "Reinspect the configured academic target before resuming.",
              );
          }
          if ((await definitionSha256(selected)) !== definition)
            throw definitionChanged();
        }

        async function assertEffectAuthority({ record }: Receipt) {
          await assertAuthority(true);
          if (
            record &&
            sha256(await recordText(selected.root, record.path)) !==
              record.sha256
          )
            throw taskProblem("conflict", "record-drift");
        }

        await assertAuthority();
        if (
          request.action === "clock" &&
          request.stage !== "release" &&
          (previous?.digest !== request.digest || previous.phase !== "done")
        )
          throw new FinishProblem(
            "conflict",
            "native-clock-mismatch",
            "Select the exact current settled Finish receipt before editing native time.",
          );
        const recovery =
          request.action === "resume" ? request.reconcileCreate : undefined;
        if (
          recovery &&
          (recovery.digest !== previous?.digest ||
            previous.taskPlan?.operation.name !== "create" ||
            (previous.taskResult !== undefined &&
              previous.taskResult.taskId !== recovery.taskId))
        )
          throw taskProblem("conflict", "create-reconciliation-mismatch");
        if (intent.retirement && !previous)
          await tasks.verifyRetirementBeforePublication(intent);
        try {
          if (previous?.digest && intent.supersedes === previous.digest) {
            if (previous.phase === "planned") {
              current = await journal.replaceUnsent(
                intent,
                async (plan, successor) => {
                  await assertEffectAuthority(previous);
                  return tasks.retireUnsent(plan, successor);
                },
              );
            } else if (previous.phase === "prepared") {
              current = await journal.replaceUnpublished(
                intent,
                async (digest) => {
                  await assertEffectAuthority(previous);
                  return !(await hasRecordAllocation(
                    selected.root,
                    selected.stateRoot,
                    digest,
                  ));
                },
              );
            } else {
              current = journal.prepare(intent);
            }
          } else {
            current = journal.prepare(intent);
          }
        } catch (error) {
          if (error instanceof FinishProblem) throw error;
          throw new FinishProblem(
            "conflict",
            "finish-intent-conflict",
            "Inspect the current receipt. Resume identical work or explicitly supersede an eligible digest.",
          );
        }

        const published = async (receipt: Receipt) => {
          const publish = () =>
            publishRecord({
              root: selected.root,
              stateRoot: selected.stateRoot,
              intent: receipt.intent,
              ...(receipt.previousRecord && {
                previous: receipt.previousRecord,
                previousDigest: journal.previousRecordDigest(receipt),
              }),
              ...(receipt.record && { existing: receipt.record }),
            });
          try {
            return await ("researchProject" in request.target
              ? withResearchProjectRecordOwner(
                  { stateRoot: selected.stateRoot, projectRoot: selected.root },
                  publish,
                )
              : publish());
          } catch (error) {
            if (error instanceof FinishProblem) {
              if (!receipt.record && error.code === "record-evidence-changed")
                throw new FinishProblem(
                  error.outcome,
                  error.code,
                  `${error.next} If the submitted digest is wrong, correct it and explicitly supersede this prepared digest. An allocated record requires identical replay.`,
                );
              if (
                error.code === "record-source-out-of-scope" ||
                error.code === "record-issued-questions-required"
              )
                throw new FinishProblem(
                  receipt.record ? "conflict" : "pending",
                  error.code,
                  receipt.record
                    ? "Restore the exact selected record and evidence before resuming."
                    : `${error.next} If the submitted scope or sources are wrong, correct them and explicitly supersede this prepared digest. An allocated record requires identical replay.`,
                );
              throw error;
            }
            if (
              error instanceof OperationalError &&
              ["symlink-target", "out-of-root"].includes(error.code)
            )
              throw new FinishProblem(
                "conflict",
                "unsafe-record-evidence",
                "Reconcile the selected evidence and its ordinary academic home.",
              );
            throw new FinishProblem(
              receipt.record ? "conflict" : "pending",
              "record-unverified",
              receipt.record
                ? "Restore the exact selected record and evidence bytes before resuming."
                : "Resume after restoring the expected bytes. If the request describes the evidence incorrectly, correct it and explicitly supersede this digest. An allocated record requires identical replay.",
            );
          }
        };

        if (request.action === "clock" && request.stage === "release") {
          const old = journal.clockRevision(current.intent, request.digest);
          if (!old) throw taskProblem("conflict", "native-clock-mismatch");
          const latest = await tasks.reconcilePlannedSurplus(
            journal.clockReceipt(current),
          );
          const surplus = [
            ...(latest.unresolvedContinuations ?? []),
            ...(latest.releasedContinuations ?? []),
          ].find(
            ({ digest, slot, taskId }) =>
              digest === request.digest &&
              slot === request.slot &&
              taskId === request.taskId,
          );
          current = journal.clockReceipt(old);
          const released = current;
          const result = await applyClock(
            request,
            current,
            journal.clock,
            tasks,
            async () => {
              await assertEffectAuthority(released);
              if (surplus) await assertEffectAuthority(latest);
            },
            {
              displaced: old.digest !== previous?.digest,
              ...(surplus && { surplus }),
            },
          );
          current = { ...current, clockSlots: result.saved };
          report.receipt = summarizeReceipt(current);
          if (report.receipt.clock) report.clock = report.receipt.clock;
          return;
        }

        if (previous && current.intent.retirement && !current.record)
          await tasks.verifyRetirementBeforePublication(current.intent);
        if (current.intent.record)
          current = journal.recorded(current, await published(current));

        if (request.action === "clock") {
          current = journal.clockReceipt(current, {
            proposed: request.interval,
          });
          if (current.intent.action === "plan" && !selected.active)
            throw new FinishProblem(
              "conflict",
              "inactive-task-target",
              "Read historical Tasks without placing a new planned interval.",
            );
          current = await tasks.reconcilePlannedSurplus(current);
          const clockReceipt = current;
          const result = await applyClock(
            request,
            current,
            journal.clock,
            tasks,
            () => assertEffectAuthority(clockReceipt),
          );
          current = { ...current, clockSlots: result.saved };
          if (request.taskId === current.taskLink?.taskId)
            report.task = result.task;
          const clock = summarizeClock(
            current,
            result.saved,
            result.observedSlot,
          );
          report.receipt = {
            ...summarizeReceipt(current),
            ...(clock && { clock }),
          };
          if (clock) report.clock = clock;
          if (clock?.state !== "witnessed") throw clockPending(current);
          return;
        }

        const saved = journal.clock.read(current.digest);
        let settled = current.taskResult;
        if (
          settled ||
          current.intent.task?.name === "track" ||
          current.intent.task?.name === "change"
        ) {
          if (!current.taskLink) throw journalUnavailable();
          if (!settled || !saved.some((slot) => slot.witness)) {
            report.task = await tasks.verify(
              current,
              current.taskLink,
              saved.length > 0 || current.intent.task?.name === "change",
            );
            if (
              current.plan?.kind === "historical-unknown" &&
              (report.task.status !== "completed" || !report.task.completedAt)
            )
              throw new FinishProblem(
                "conflict",
                "historical-task-completion-unverified",
                "Confirm the same Task is already completed with its original completion timestamp before recording its prior effort.",
              );
            settled ??= {
              schemaVersion: 1,
              operationId:
                current.taskPlan?.operationId ?? operationId(current),
              outcome: "applied",
              taskId: report.task.taskId,
              registerFresh: true,
              ...(report.task.completedAt && {
                completedAt: report.task.completedAt,
              }),
            };
          }
        } else if (current.intent.task) {
          if (!current.taskPlan)
            current = journal.bindTask(current, await tasks.prepare(current));
          const receipt = current;
          const plan = receipt.taskPlan;
          if (!plan) throw journalUnavailable();
          async function recheck() {
            try {
              await assertEffectAuthority(receipt);
            } catch (error) {
              return error instanceof FinishProblem
                ? error.code
                : "send-authority-unavailable";
            }
          }
          const blocked = await recheck();
          if (blocked) throw taskProblem("conflict", blocked);
          const effect = await tasks.apply(
            plan,
            receipt.intent,
            recheck,
            recovery && {
              taskId: recovery.taskId,
              ownerRef: recovery.ownerRef,
            },
          );
          if (
            effect.outcome !== "applied" ||
            !effect.registerFresh ||
            !effect.taskId
          )
            throw taskProblem(
              effect.outcome === "conflict" ? "conflict" : "pending",
              effect.code ?? "task-effect-unverified",
            );
          settled = {
            schemaVersion: 1,
            operationId: effect.operationId,
            outcome: "applied",
            taskId: effect.taskId,
            registerFresh: true,
            ...(effect.code && { code: effect.code }),
            ...(effect.completedAt && { completedAt: effect.completedAt }),
          };
          report.task = await tasks.verify(
            { ...current, taskResult: settled },
            { listId: plan.listId, taskId: effect.taskId },
          );
        }
        await assertAuthority();
        current = journal.done(current, settled);
        const view = journal.inspect(request.target, request.sessionId);
        current = await tasks.reconcilePlannedSurplus(
          journal.clockReceipt(current, { effort: view }),
        );
        report.receipt = summarizeReceipt(current);
        if (current.record)
          report.latestRecord = {
            ...current.record,
            date: current.intent.date,
            ...(current.intent.record && { next: current.intent.record.next }),
          };
        Object.assign(report, summarizeEffort(view));
        const clock = summarizeClock(current, saved);
        if (clock) report.clock = clock;
        if (clock?.state === "superseded")
          throw new FinishProblem(
            "conflict",
            "native-clock-newer-intent",
            "Preserve the Task and use its current Finish timing intent.",
          );
        const clockTask = await verifyClockReceipt(current, tasks);
        if (clockTask) {
          report.task = clockTask.task;
          report.taskRegisterFresh = clockTask.registerFresh;
        }
        if (clock?.state === "pending") throw clockPending(current);
      });
    } catch (error) {
      if (error instanceof FinishProblem) throw error;
      throw journalUnavailable();
    }
    return report;
  } catch (error) {
    if (!(error instanceof FinishProblem)) throw error;
    if (
      current &&
      ["native-clock-provider-drift", "native-clock-manual-edit"].includes(
        error.code,
      )
    ) {
      report.receipt = summarizeReceipt(current, true);
      if (report.receipt.clock) report.clock = report.receipt.clock;
    }
    return {
      ...report,
      ...(current && !report.receipt && { receipt: summarizeReceipt(current) }),
      outcome: error.outcome,
      issue: asIssue(error),
    };
  }
}

function taskProblem(outcome: FinishProblem["outcome"], code: string) {
  const next =
    code === "unknown-create-outcome"
      ? "Confirm the exact existing provider occurrence and obtain the owner’s evidence reference, then resume this digest with reconcileCreate. The service sends no second create."
      : code === "stale-snapshot"
        ? "Inspect the new provider snapshot. Explicitly supersede this digest to prepare a fresh plan only if the original operation is proven unsent."
        : "Check the exact Task identity, provider readback and local register, then resume the same activity.";
  return new FinishProblem(outcome, code, next);
}
