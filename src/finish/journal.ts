import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { recordIdentity } from "../contract/numbered-record-identity.js";
import {
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
} from "../tasks/task-execution-plan.js";
import type {
  TaskExecutionPlan,
  TaskExecutionResult,
} from "../tasks/task-execution-types.js";
import type { NativeInterval } from "./clock-interval.js";
import {
  type ClockRoute,
  type ClockSlot,
  type ClockStore,
  clockStore,
  pendingClockSql,
  surplusClockSql,
} from "./clock-storage.js";
import type { RecordClaims } from "./finish-target.js";
import {
  effortActivityId,
  estimatePlan,
  inspectEffort,
  integer,
  text,
} from "./journal-effort.js";
import {
  journalTargetKey as targetKey,
  withFinishDatabase,
} from "./journal-storage.js";
import {
  type FinishForecast,
  type FinishIntent,
  intentDigest,
  parseFinishRequest,
  type Target,
  type TaskEffect,
} from "./request.js";
import {
  actualClockIdentities,
  type ClockIdentities,
  type PlannedContinuation,
  plannedClockContinuations,
  plansClock,
  surplusClockContinuations,
} from "./task-clock.js";
import {
  clearPublishedTaskTimingHandoff,
  taskTimingHandoffPage,
} from "./task-timing-handoff.js";
import { type Planned, storedPlanSchema } from "./time.js";

const evidenceText = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => !/\p{Cc}/u.test(value));
const recordSchema = z.strictObject({
  path: evidenceText,
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
});
const successfulTaskResult = z.strictObject({
  schemaVersion: z.literal(1),
  operationId: evidenceText,
  outcome: z.literal("applied"),
  taskId: evidenceText,
  registerFresh: z.literal(true),
  completedAt: z.iso.datetime({ offset: true }).optional(),
  code: evidenceText.optional(),
});
function taskResult(input: unknown) {
  const { code, completedAt, ...result } = successfulTaskResult.parse(input);
  return {
    ...result,
    ...(code === undefined ? {} : { code }),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
}

const phaseSchema = z.enum(["prepared", "recorded", "planned", "done"]);

type PublishedRecord = z.infer<typeof recordSchema>;
type TaskLink = { listId: string; taskId: string };

export type Receipt = {
  intent: FinishIntent;
  digest: string;
  revision: number;
  plan: Planned | null;
  previousRecord?: PublishedRecord;
  record?: PublishedRecord;
  taskPlan?: TaskExecutionPlan;
  taskResult?: TaskExecutionResult;
  taskLink?: TaskLink;
  phase: z.infer<typeof phaseSchema>;
  clockSlots?: ClockSlot[];
  clockIdentities?: ClockIdentities;
  plannedSurplus?: PlannedContinuation[];
  unresolvedContinuations?: PlannedContinuation[];
  releasedContinuations?: PlannedContinuation[];
  surplusUnavailable?: true;
  clockRoute?: ClockRoute;
  clockOverlaps?: { planned: boolean; actual: boolean };
};

export type InspectionPage = {
  recentOffset?: number;
  pendingOffset?: number;
  forecast?: FinishForecast;
};
export type JournalInspection = ReturnType<typeof inspectEffort> & {
  forecast?: NonNullable<ReturnType<typeof inspectEffort>["forecast"]> & {
    uncertainNativeHolds: number;
  };
  recent: Receipt[];
  pending: Receipt[];
  recentCount: number;
  pendingCount: number;
  surplusUnavailable?: true;
};

export type SessionJournal = {
  clock: ClockStore;
  clockReceipt(
    receipt: Receipt,
    options?: {
      effort?: Pick<JournalInspection, "overlappingClocks" | "historicalPlans">;
      proposed?: NativeInterval;
    },
  ): Receipt;
  get(
    target: Target,
    sessionId: string,
    activityId: string,
  ): Receipt | undefined;
  clockRevision(intent: FinishIntent, digest: string): Receipt | undefined;
  prepare(intent: FinishIntent): Receipt;
  replaceUnpublished(
    intent: FinishIntent,
    checkUnallocated: (digest: string) => Promise<boolean>,
  ): Promise<Receipt>;
  previousRecordDigest(receipt: Receipt): string | undefined;
  replaceUnsent(
    intent: FinishIntent,
    retire: (plan: TaskExecutionPlan, successor: string) => Promise<boolean>,
  ): Promise<Receipt>;
  recorded(receipt: Receipt, record: PublishedRecord): Receipt;
  bindTask(receipt: Receipt, plan: TaskExecutionPlan): Receipt;
  done(receipt: Receipt, result?: TaskExecutionResult): Receipt;
  inspect(
    target: Target,
    sessionId?: string,
    page?: InspectionPage,
  ): JournalInspection;
};

type Row = Record<string, SQLOutputValue>;
type ActivityKey = [target: string, session: string, activity: string];
type Stored = { receipt: Receipt; planOrigin: number };

function activityKey({
  target,
  sessionId,
  activityId,
}: FinishIntent): ActivityKey {
  return [targetKey(target), sessionId, activityId];
}

function taskLink(task: TaskEffect | undefined): TaskLink | undefined {
  return task && "taskId" in task
    ? { listId: task.listId, taskId: task.taskId }
    : undefined;
}

function finishIntent(input: unknown): FinishIntent {
  const request = parseFinishRequest(input);
  if (request.action !== "commit" && request.action !== "plan")
    throw new Error("A Finish journal entry requires a plan or commit intent.");
  return request;
}

function optionalJson<T>(
  row: Row,
  field: string,
  parse: (value: unknown) => T,
) {
  return row[field] === null ? undefined : parse(JSON.parse(text(row, field)));
}

function samePlan(left: TaskExecutionPlan, right: TaskExecutionPlan): boolean {
  return taskExecutionPlanDigest(left) === taskExecutionPlanDigest(right);
}

function assertMatchingTaskPlan(intent: FinishIntent, plan: TaskExecutionPlan) {
  const task = intent.task;
  const target = intent.target;
  const expectedKind = "module" in target ? "module" : "research-project";
  const expectedKey =
    "module" in target
      ? `${target.semester}/${target.module}`
      : target.researchProject;
  if (
    !task ||
    task.name === "track" ||
    plan.target.kind !== expectedKind ||
    plan.target.key !== expectedKey ||
    plan.listId !== task.listId
  )
    throw new Error(
      "Finish Task plan target conflicts with the persisted intent.",
    );
  const { listId: _listId, ...expected } = task;
  if (expected.name === "create") {
    const { sourceOccurrenceId, ...operation } = expected;
    if (
      plan.sourceOccurrenceId === sourceOccurrenceId &&
      isDeepStrictEqual(plan.operation, operation)
    )
      return;
  } else if (
    plan.sourceOccurrenceId === undefined &&
    isDeepStrictEqual(plan.operation, expected)
  ) {
    return;
  }
  throw new Error("Finish Task operation conflicts with the persisted intent.");
}

function readStored(row: Row): Stored {
  const intent = finishIntent(JSON.parse(text(row, "intent")));
  const digest = text(row, "digest");
  const revision = integer(row, "revision");
  const phase = phaseSchema.parse(row.phase);
  const previousRecord = optionalJson(
    row,
    "previous_record",
    recordSchema.parse,
  );
  const record = optionalJson(row, "record", recordSchema.parse);
  const taskPlan = optionalJson(row, "task_plan", parseTaskExecutionPlan);
  const result = optionalJson(row, "task_result", taskResult);
  const link =
    row.task_list === null
      ? undefined
      : {
          listId: text(row, "task_list"),
          taskId: text(row, "task_id"),
        };
  const known = taskLink(intent.task);
  if (
    !isDeepStrictEqual(activityKey(intent), [
      row.target,
      row.session,
      row.activity,
    ]) ||
    intent.evidenceRef !== row.evidence_ref ||
    intentDigest(intent) !== digest ||
    (revision === 1) !== (intent.supersedes === undefined) ||
    (record !== undefined && (!intent.record || phase === "prepared")) ||
    (phase === "recorded" && !record) ||
    ((phase === "planned" || phase === "done") && intent.record && !record) ||
    (phase === "planned" && (!taskPlan || result)) ||
    (phase === "done" && intent.task && !result) ||
    (result && (!link || link.taskId !== result.taskId)) ||
    (known && !isDeepStrictEqual(link, known)) ||
    (result &&
      taskPlan &&
      (taskPlan.operationId !== result.operationId ||
        taskPlan.listId !== link?.listId))
  )
    throw new Error("Finish journal receipt integrity check failed.");
  if (taskPlan && intent.task) assertMatchingTaskPlan(intent, taskPlan);
  return {
    planOrigin: integer(row, "plan_origin"),
    receipt: {
      intent,
      digest,
      revision,
      plan: storedPlanSchema.parse(JSON.parse(text(row, "plan"))),
      ...(previousRecord === undefined ? {} : { previousRecord }),
      ...(record === undefined ? {} : { record }),
      ...(taskPlan === undefined ? {} : { taskPlan }),
      ...(result === undefined ? {} : { taskResult: result }),
      ...(link === undefined ? {} : { taskLink: link }),
      phase,
    },
  };
}

function currentEntry(
  database: DatabaseSync,
  key: ActivityKey,
): Stored | undefined {
  const row = database
    .prepare(
      "SELECT * FROM revisions WHERE target = ? AND session = ? AND activity = ? AND current = 1",
    )
    .get(...key);
  return row && readStored(row);
}

function requireCurrent(database: DatabaseSync, receipt: Receipt): Receipt {
  const current = currentEntry(database, activityKey(receipt.intent))?.receipt;
  if (
    !current ||
    current.revision !== receipt.revision ||
    current.digest !== receipt.digest
  )
    throw new Error("Finish receipt is stale; inspect the current activity.");
  return current;
}

function canReplaceDisposition(
  intent: FinishIntent,
  current: Receipt,
  replacement?: "unsent" | "unpublished",
) {
  const prior = current.intent.retirement;
  if (!prior) return !intent.retirement;
  if (!intent.retirement || !replacement) return false;
  if (replacement === "unsent")
    return (
      intentDigest(intent) ===
      intentDigest({
        ...current.intent,
        supersedes: current.digest,
      })
    );
  return (
    intent.retirement.action === prior.action &&
    intent.retirement.mode === prior.mode &&
    intent.retirement.ownerRef === prior.ownerRef &&
    intent.evidenceRef === current.intent.evidenceRef
  );
}

function assertCorrection(
  intent: FinishIntent,
  current?: Receipt,
  replacement?: "unsent" | "unpublished",
) {
  if (!current && intent.supersedes === undefined) return;
  if (
    !current ||
    (current.phase !== "done" &&
      !(
        (replacement === "unsent" &&
          current.phase === "planned" &&
          current.taskPlan &&
          isDeepStrictEqual(intent.task, current.intent.task)) ||
        (replacement === "unpublished" &&
          current.phase === "prepared" &&
          current.intent.record &&
          intent.record &&
          isDeepStrictEqual(intent.record.scope, current.intent.record.scope) &&
          isDeepStrictEqual(intent.task, current.intent.task))
      )) ||
    intent.supersedes !== current.digest ||
    !canReplaceDisposition(intent, current, replacement) ||
    intent.definitionSha256 !== current.intent.definitionSha256 ||
    (current.intent.action === "commit" && intent.action === "plan") ||
    (current.record && !intent.record) ||
    (intent.record?.openTask &&
      current.taskLink &&
      (!isDeepStrictEqual(intent.record.openTask, current.taskLink) ||
        current.taskResult?.completedAt ||
        current.taskPlan?.operation.name === "complete"))
  )
    throw new Error(
      "Finish correction conflicts with the current settled activity or its authority.",
    );
}

function correctionTask(intent: FinishIntent, current: Receipt | undefined) {
  const requested = intent.task;
  const known = taskLink(requested);
  if (!current) return { link: known };
  if (!requested || isDeepStrictEqual(requested, current.intent.task)) {
    const verifyPriorCompletion =
      requested?.name === "track" &&
      intent.plan?.kind === "historical-unknown" &&
      current.taskResult?.completedAt === undefined;
    return {
      link: current.taskLink,
      plan: current.taskPlan,
      result: verifyPriorCompletion ? undefined : current.taskResult,
    };
  }
  if (
    current.intent.action === "plan" &&
    known &&
    isDeepStrictEqual(known, current.taskLink) &&
    (requested.name === "track" ||
      requested.name === (intent.action === "plan" ? "change" : "complete"))
  )
    return { link: known };
  throw new Error(
    "Finish correction cannot substitute or repeat a Task effect.",
  );
}

function effectivePlan(
  database: DatabaseSync,
  intent: FinishIntent,
  current: Stored | undefined,
  link: TaskLink | undefined,
) {
  if (intent.retirement) return { plan: null, origin: null };
  if (intent.plan && intent.plan.kind !== "historical-unknown")
    return { plan: intent.plan, origin: null };
  const effect = intent.task;
  const doDate = effect && "doDate" in effect ? effect.doDate : undefined;
  const clock = clockStore(database);
  const shared =
    link &&
    database
      .prepare(
        `SELECT plan, plan_origin FROM revisions AS r WHERE phase = 'done' AND task_list = ? AND task_id = ?
         AND json_type(plan) <> 'null' AND revision = (
           SELECT max(revision) FROM revisions WHERE phase = 'done'
             AND target = r.target AND session = r.session AND activity = r.activity
         )
         ORDER BY plan_origin DESC, rowid DESC LIMIT 1`,
      )
      .get(link.listId, link.taskId);
  const sharedPlan =
    shared && storedPlanSchema.parse(JSON.parse(text(shared, "plan")));
  const currentPlan = current?.receipt.plan;
  const sharedOrigin = shared && integer(shared, "plan_origin");
  if (intent.plan?.kind === "historical-unknown") {
    const known = [
      { plan: currentPlan, origin: current?.planOrigin },
      { plan: sharedPlan, origin: sharedOrigin },
    ].filter(({ plan }) => plan && plan.kind !== "historical-unknown");
    const origin = known[0]?.origin;
    if (
      known.some(({ origin: value }) => value !== origin) ||
      (origin !== undefined &&
        !database
          .prepare(
            `SELECT 1 FROM revisions WHERE rowid = ? AND json_extract(intent, '$.action') = 'commit'
           AND json_extract(intent, '$.task.name') = 'track' AND json_type(intent, '$.plan') IS NULL
           AND json_extract(plan, '$.kind') = 'minutes' AND json_extract(plan, '$.basis') <> 'override'`,
          )
          .get(origin))
    )
      throw new Error(
        "A recorded original plan cannot be replaced with an unknown historical plan.",
      );
    return {
      plan: intent.plan,
      origin: origin ?? current?.planOrigin ?? sharedOrigin ?? null,
    };
  }
  const inherited =
    sharedPlan?.kind === "historical-unknown" &&
    sharedOrigin === current?.planOrigin
      ? sharedPlan
      : (currentPlan ?? sharedPlan);
  const origin = currentPlan ? current?.planOrigin : sharedOrigin;
  const scheduling =
    intent.action === "plan" ||
    effect?.name === "create" ||
    effect?.name === "change";
  if (
    inherited &&
    origin !== undefined &&
    (!scheduling || inherited.kind !== "historical-unknown")
  ) {
    if (effect?.name !== "change") return { plan: inherited, origin };
    const observed = clock.observedPlans(origin).get(origin);
    const plan = observed ?? inherited;
    if (plan.kind !== "historical-unknown") {
      const minutes =
        plan.kind === "minutes"
          ? plan.minutes
          : plan.intervals.reduce(
              (total, { start, end }) =>
                total + (Date.parse(end) - Date.parse(start)),
              0,
            ) / 60_000;
      return {
        plan: {
          kind: "minutes" as const,
          date: effect.doDate,
          minutes,
          basis:
            inherited.kind === "historical-unknown"
              ? ("override" as const)
              : (inherited.basis ?? ("override" as const)),
        },
        origin: null,
      };
    }
  }
  if (!scheduling) return { plan: null, origin: null };
  const date = doDate ?? intent.date;
  return {
    plan: estimatePlan(
      database,
      targetKey(intent.target),
      { kind: intent.kind, date, workload: intent.workload },
      clock.observedPlans(),
    ),
    origin: null,
  };
}

const nullableJson = (value: unknown) =>
  value === undefined ? null : JSON.stringify(value);

function prepareRevision(
  database: DatabaseSync,
  input: FinishIntent,
  correction?: "unsent" | "unpublished",
) {
  const intent = finishIntent(input);
  const key = activityKey(intent);
  const digest = intentDigest(intent);
  const stored = currentEntry(database, key);
  const current = stored?.receipt;
  if (current?.digest === digest) return { apply: () => current };
  assertCorrection(intent, current, correction);
  if (
    database
      .prepare(
        "SELECT 1 FROM revisions WHERE evidence_ref = ? AND (target, session, activity) <> (?, ?, ?) LIMIT 1",
      )
      .get(intent.evidenceRef, ...key)
  )
    throw new Error(
      "Finish evidence reference already belongs to another activity.",
    );
  const unsent = current?.phase === "planned" ? current.taskPlan : undefined;
  const task = unsent
    ? { link: current?.taskLink }
    : correctionTask(intent, current);
  if (
    !current &&
    intent.retirement &&
    task.link &&
    database
      .prepare(
        `SELECT 1 FROM revisions WHERE current = 1 AND task_list = ? AND task_id = ?
      AND json_type(intent, '$.retirement') IS NOT NULL LIMIT 1`,
      )
      .get(task.link.listId, task.link.taskId)
  )
    throw new Error(
      "This Task already has a retirement. Reuse the original activity.",
    );
  const { plan, origin } = effectivePlan(database, intent, stored, task.link);
  return {
    unsent,
    digest,
    apply,
    unpublished: correction === "unpublished" ? current?.digest : undefined,
  };
  function apply() {
    database.exec("BEGIN IMMEDIATE");
    try {
      if (current)
        database
          .prepare(
            "UPDATE revisions SET current = 0 WHERE target = ? AND session = ? AND activity = ? AND current = 1",
          )
          .run(...key);
      database
        .prepare(`INSERT INTO revisions (
        target, session, activity, revision, current, digest, evidence_ref, intent, plan, plan_origin,
        previous_record, phase, task_plan, task_result, task_list, task_id
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, coalesce(?, (SELECT coalesce(max(rowid), 0) + 1 FROM revisions)),
        ?, 'prepared', ?, ?, ?, ?)`)
        .run(
          ...key,
          (current?.revision ?? 0) + 1,
          digest,
          intent.evidenceRef,
          JSON.stringify(intent),
          JSON.stringify(plan),
          origin,
          nullableJson(current?.record ?? current?.previousRecord),
          nullableJson(task.plan),
          nullableJson(task.result),
          task.link?.listId ?? null,
          task.link?.taskId ?? null,
        );
      clearPublishedTaskTimingHandoff(database, ...key, intent.evidenceRef);
      const prepared = currentEntry(database, key);
      if (!prepared)
        throw new Error("Finish journal could not read its prepared receipt.");
      database.exec("COMMIT");
      return prepared.receipt;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
}

function checkpoint(database: DatabaseSync, receipt: Receipt): Receipt {
  const key = activityKey(receipt.intent);
  const update = database
    .prepare(`UPDATE revisions SET phase = ?, record = ?, task_plan = ?, task_result = ?, task_list = ?, task_id = ?
      WHERE target = ? AND session = ? AND activity = ? AND current = 1 AND digest = ?`)
    .run(
      receipt.phase,
      nullableJson(receipt.record),
      nullableJson(receipt.taskPlan),
      nullableJson(receipt.taskResult),
      receipt.taskLink?.listId ?? null,
      receipt.taskLink?.taskId ?? null,
      ...key,
      receipt.digest,
    );
  const observed = currentEntry(database, key)?.receipt;
  if (
    update.changes !== 1 ||
    !observed ||
    !isDeepStrictEqual(observed, receipt)
  )
    throw new Error("Finish journal checkpoint did not match its readback.");
  return observed;
}

const pageSize = 8;
const offsetSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

function clockReceipt(
  receipt: Receipt,
  clock: ClockStore,
  database: DatabaseSync,
  {
    overlappingClocks,
    historicalPlans,
  }: Pick<JournalInspection, "overlappingClocks" | "historicalPlans">,
): Receipt {
  const id = effortActivityId(...activityKey(receipt.intent));
  const knownMissing = historicalPlans.get(id);
  const clockRoute = clock.route(receipt);
  let clockIdentities: ClockIdentities | undefined;
  const planned = new Map<string, PlannedContinuation>();
  if (!plansClock(receipt) && receipt.taskLink) {
    if (receipt.revision > 1) {
      const prior = database
        .prepare(
          `SELECT * FROM revisions WHERE target = ? AND session = ? AND activity = ?
         AND phase = 'done' AND revision < ? ORDER BY revision`,
        )
        .iterate(...activityKey(receipt.intent), receipt.revision);
      for (const row of prior) {
        const previous = readStored(row).receipt;
        if (plansClock(previous)) {
          if (
            previous.plan?.kind !== "intervals" ||
            !isDeepStrictEqual(receipt.taskLink, previous.taskLink)
          )
            continue;
          for (const item of plannedClockContinuations(
            previous,
            clock.read(previous.digest),
          )) {
            if (item.taskId || !planned.has(item.occurrenceId))
              planned.set(item.occurrenceId, item);
          }
        } else {
          clockIdentities = actualClockIdentities(
            previous,
            clockIdentities,
            clock.route(previous).occupied,
          );
        }
      }
    }
    clockIdentities = actualClockIdentities(
      receipt,
      clockIdentities,
      clockRoute.occupied,
    );
  }
  const plannedSurplus =
    planned.size > 0
      ? surplusClockContinuations(
          {
            ...receipt,
            clockRoute,
            ...(clockIdentities && { clockIdentities }),
          },
          planned.values(),
        )
      : undefined;
  return {
    ...receipt,
    ...(plannedSurplus?.length && { plannedSurplus }),
    ...(knownMissing &&
      receipt.plan?.kind === "minutes" &&
      !plansClock(receipt) && { plan: knownMissing }),
    clockSlots: clock.read(receipt.digest),
    clockRoute,
    ...(clockIdentities && { clockIdentities }),
    clockOverlaps: {
      planned: overlappingClocks.planned.has(id),
      actual: overlappingClocks.actual.has(id),
    },
  };
}

function inspect(
  database: DatabaseSync | undefined,
  target: Target,
  sessionId?: string,
  page: InspectionPage = {},
  checkSurplus?: (receipt: Receipt) => Receipt,
): JournalInspection {
  const key = targetKey(target);
  const clock = database ? clockStore(database) : undefined;
  const requested = page.forecast?.replacing;
  const replacing =
    requested && clock?.confirmsReplacement(key, requested)
      ? requested
      : undefined;
  let uncertainNativeHolds = 0;
  const horizon = page.forecast?.horizon;
  const { forecast: forecastDetails, ...effort } = inspectEffort(
    database,
    key,
    sessionId,
    clock?.observedPlans(),
    undefined,
    page.forecast && {
      query: page.forecast,
      replacing,
      native:
        clock?.currentIntervals(replacing?.digest, ({ start, end }) => {
          if (
            horizon &&
            Date.parse(start) < Date.parse(horizon.end) &&
            Date.parse(end) > Date.parse(horizon.start)
          )
            uncertainNativeHolds += 1;
        }) ?? [],
    },
  );
  const forecast = forecastDetails && {
    ...forecastDetails,
    uncertainNativeHolds,
  };
  if (!database || !clock)
    return {
      recent: [],
      pending: [],
      recentCount: 0,
      pendingCount: 0,
      ...effort,
      ...(forecast && { forecast }),
    };
  const recentOffset = offsetSchema.parse(page.recentOffset ?? 0);
  const pendingOffset = offsetSchema.parse(page.pendingOffset ?? 0);
  const forDisplay = (row: Row) => {
    const receipt = clockReceipt(
      readStored(row).receipt,
      clock,
      database,
      effort,
    );
    return checkSurplus && receipt.plannedSurplus?.length
      ? checkSurplus(receipt)
      : receipt;
  };
  const surplusPending = new Set<string>();
  let surplusUnavailable = false;
  if (checkSurplus) {
    const candidates = database.prepare(
      `SELECT * FROM revisions WHERE target = ? AND current = 1 AND ${surplusClockSql()}`,
    );
    for (const row of candidates.iterate(key)) {
      const receipt = forDisplay(row);
      if (receipt.surplusUnavailable) surplusUnavailable = true;
      if (receipt.surplusUnavailable || receipt.unresolvedContinuations?.length)
        surplusPending.add(receipt.digest);
    }
  }
  const pendingWhere = `target = ? AND current = 1 AND (
    phase <> 'done' OR (${pendingClockSql()}) OR digest IN (SELECT value FROM json_each(?))
  )`;
  const overlapJson = JSON.stringify({
    planned: [...effort.overlappingClocks.planned],
    actual: [...effort.overlappingClocks.actual],
  });
  const pendingBindings = [
    key,
    overlapJson,
    JSON.stringify([...surplusPending]),
  ] as const;
  const pending = database
    .prepare(
      `SELECT * FROM revisions WHERE ${pendingWhere} ORDER BY rowid DESC LIMIT ? OFFSET ?`,
    )
    .all(...pendingBindings, pageSize, pendingOffset);
  const recent = database
    .prepare(
      "SELECT * FROM revisions WHERE target = ? AND current = 1 AND (? IS NULL OR session = ?) ORDER BY rowid DESC LIMIT ? OFFSET ?",
    )
    .all(key, sessionId ?? null, sessionId ?? null, pageSize, recentOffset);
  const pendingCount =
    database
      .prepare(`SELECT count(*) AS total FROM revisions WHERE ${pendingWhere}`)
      .get(...pendingBindings) ?? {};
  const recentCount =
    database
      .prepare(
        "SELECT count(*) AS total FROM revisions WHERE target = ? AND current = 1 AND (? IS NULL OR session = ?)",
      )
      .get(key, sessionId ?? null, sessionId ?? null) ?? {};
  return {
    recent: recent.map(forDisplay),
    pending: pending.map(forDisplay),
    recentCount: integer(recentCount, "total"),
    pendingCount: integer(pendingCount, "total"),
    ...(surplusUnavailable && { surplusUnavailable: true }),
    ...effort,
    ...(forecast && { forecast }),
  };
}

function sessionJournal(database: DatabaseSync): SessionJournal {
  const clock = clockStore(database);
  return {
    clock,
    clockReceipt(receipt, { effort, proposed } = {}) {
      const { target, sessionId } = receipt.intent;
      return clockReceipt(
        receipt,
        clock,
        database,
        effort ??
          inspectEffort(
            database,
            targetKey(target),
            sessionId,
            clock.observedPlans(undefined, true),
            proposed && receipt.plan?.kind === "minutes" && plansClock(receipt)
              ? {
                  activityId: effortActivityId(...activityKey(receipt.intent)),
                  interval: proposed,
                }
              : undefined,
          ),
      );
    },
    get: (target, session, activity) =>
      currentEntry(database, [targetKey(target), session, activity])?.receipt,
    clockRevision(intent, digest) {
      const stored = database
        .prepare(
          "SELECT * FROM revisions WHERE target = ? AND session = ? AND activity = ? AND digest = ? AND phase = 'done'",
        )
        .get(...activityKey(intent), digest);
      return stored && readStored(stored).receipt;
    },
    prepare: (intent) => prepareRevision(database, intent).apply(),
    previousRecordDigest(receipt) {
      if (!receipt.previousRecord) return undefined;
      const row = database
        .prepare(
          "SELECT digest FROM revisions WHERE target = ? AND session = ? AND activity = ? AND revision < ? AND record = ? ORDER BY revision DESC LIMIT 1",
        )
        .get(
          ...activityKey(receipt.intent),
          receipt.revision,
          JSON.stringify(receipt.previousRecord),
        );
      if (!row) throw new Error("The preceding published record is missing.");
      return text(row, "digest");
    },
    async replaceUnpublished(intent, checkUnallocated) {
      const replacement = prepareRevision(database, intent, "unpublished");
      if (
        replacement.unpublished &&
        !(await checkUnallocated(replacement.unpublished))
      )
        throw new Error(
          "The previous record already has a publication allocation.",
        );
      return replacement.apply();
    },
    async replaceUnsent(intent, retire) {
      const replacement = prepareRevision(database, intent, "unsent");
      if (
        replacement.unsent &&
        !(await retire(replacement.unsent, `finish:${replacement.digest}`))
      )
        throw new Error("The previous Task operation may already have sent.");
      return replacement.apply();
    },
    recorded(receipt, result) {
      const current = requireCurrent(database, receipt);
      const record = recordSchema.parse(result);
      if (
        !current.intent.record ||
        (current.record && !isDeepStrictEqual(current.record, record))
      )
        throw new Error(
          "Finish record conflicts with the persisted intent or output.",
        );
      if (current.record) return current;
      if (current.phase !== "prepared")
        throw new Error("Finish record is out of order.");
      return checkpoint(database, { ...current, record, phase: "recorded" });
    },
    bindTask(receipt, candidate) {
      const current = requireCurrent(database, receipt);
      const plan = parseTaskExecutionPlan(candidate);
      assertMatchingTaskPlan(current.intent, plan);
      if (current.taskPlan) {
        if (!samePlan(current.taskPlan, plan))
          throw new Error(
            "Finish Task plan differs from the exact persisted plan.",
          );
        return current;
      }
      if (
        (current.intent.record && !current.record) ||
        current.taskResult ||
        current.phase === "done"
      )
        throw new Error("Finish Task planning is out of order.");
      const used = database
        .prepare(
          "SELECT target, session, activity, task_plan FROM revisions WHERE json_extract(task_plan, '$.operationId') = ?",
        )
        .iterate(plan.operationId);
      for (const match of used) {
        if (
          !isDeepStrictEqual(
            [match.target, match.session, match.activity],
            activityKey(current.intent),
          ) ||
          !samePlan(
            plan,
            parseTaskExecutionPlan(JSON.parse(text(match, "task_plan"))),
          )
        )
          throw new Error(
            "Finish Task operation ID already binds a different activity or plan.",
          );
      }
      return checkpoint(database, {
        ...current,
        taskPlan: plan,
        phase: "planned",
      });
    },
    done(receipt, candidate) {
      const current = requireCurrent(database, receipt);
      if (current.intent.record && !current.record)
        throw new Error("Finish cannot settle before the record is verified.");
      const result =
        candidate === undefined ? undefined : taskResult(candidate);
      const task = current.intent.task;
      const saved = current.taskResult;
      if (saved || !task) {
        if (result && !isDeepStrictEqual(saved, result))
          throw new Error(
            saved
              ? "Finish Task result differs from the exact persisted receipt."
              : "Unexpected Finish Task result.",
          );
        return current.phase === "done"
          ? current
          : checkpoint(database, { ...current, phase: "done" });
      }
      const plan = current.taskPlan;
      if (
        !result ||
        (task.name !== "track" && task.name !== "change" && !plan) ||
        (plan && result.operationId !== plan.operationId) ||
        ("taskId" in task && task.taskId !== result.taskId)
      )
        throw new Error(
          "Finish requires a fresh applied result for the exact persisted Task effect.",
        );
      return checkpoint(database, {
        ...current,
        taskResult: result,
        taskLink: { listId: task.listId, taskId: result.taskId },
        phase: "done",
      });
    },
    inspect: (target, sessionId, page) =>
      inspect(database, target, sessionId, page),
  };
}

export async function withFinishJournal<T>(
  stateRoot: string,
  run: (journal: SessionJournal) => Promise<T>,
): Promise<T> {
  return withFinishDatabase(stateRoot, true, (database) => {
    if (!database) throw new Error("Finish journal is unavailable.");
    return run(sessionJournal(database));
  });
}

export async function inspectFinishJournal(
  stateRoot: string | undefined,
  target: Target,
  sessionId?: string,
  page?: InspectionPage & {
    includeRecordClaims?: true;
    taskOperationOffset?: number;
    inspectSurplus?: () => Promise<(receipt: Receipt) => Receipt>;
  },
): Promise<
  JournalInspection & {
    recordClaims: RecordClaims;
    taskTimingHandoffs?: ReturnType<typeof taskTimingHandoffPage>;
  }
> {
  const inspectTarget = (
    database?: DatabaseSync,
    checkSurplus?: (receipt: Receipt) => Receipt,
  ) => ({
    ...inspect(database, target, sessionId, page, checkSurplus),
    ...(page?.taskOperationOffset !== undefined && {
      taskTimingHandoffs: taskTimingHandoffPage(
        database,
        target,
        page.taskOperationOffset,
      ),
    }),
    recordClaims: recordClaims(
      page?.includeRecordClaims ? database : undefined,
      target,
    ),
  });
  if (stateRoot === undefined) return inspectTarget();
  const initial = await withFinishDatabase(
    stateRoot,
    false,
    async (database) => {
      if (
        page?.inspectSurplus &&
        database
          ?.prepare(
            `SELECT 1 FROM revisions WHERE target = ? AND current = 1 AND ${surplusClockSql()} LIMIT 1`,
          )
          .get(targetKey(target))
      )
        return undefined;
      return inspectTarget(database);
    },
  );
  if (initial) return initial;
  const checkSurplus = await page?.inspectSurplus?.();
  return withFinishDatabase(stateRoot, false, async (database) =>
    inspectTarget(database, checkSurplus),
  );
}

function recordClaims(database: DatabaseSync | undefined, target: Target) {
  const claims: RecordClaims = new Map();
  if (!database) return claims;
  const rows = database
    .prepare(
      "SELECT * FROM revisions WHERE target = ? AND record IS NOT NULL ORDER BY session, activity, revision DESC",
    )
    .iterate(targetKey(target));
  let latestPublishedActivity: readonly [string, string] | undefined;
  for (const row of rows) {
    const { digest, intent, record } = readStored(row).receipt;
    if (!record || !intent.record || claims.has(record.path))
      throw new Error("Finish journal record identity check failed.");
    const { sessionId, activityId, actual, date } = intent;
    if (
      latestPublishedActivity?.[0] === sessionId &&
      latestPublishedActivity[1] === activityId
    ) {
      claims.set(record.path, undefined);
      continue;
    }
    latestPublishedActivity = [sessionId, activityId];
    const measured = actual?.kind === "measured" ? actual.intervals : [];
    const scope = intent.record.scope;
    const identity = recordIdentity(
      "meeting" in scope
        ? { unit: scope.unit }
        : {
            target: scope.target ?? intent.title,
            unit: scope.units.length === 1 ? scope.units[0] : undefined,
            units: scope.units,
            mode:
              intent.kind === "final-review"
                ? "final-review"
                : intent.kind === "past-assessment" &&
                    (intent.retirement || intent.record.studyEvidence)
                  ? "final-attempt"
                  : undefined,
            sources: intent.record.sources,
          },
      scope.area === "40 Past Papers",
    );
    let firstStart = Infinity;
    let finalSpell: { start: number; end: number } | undefined;
    for (const interval of measured) {
      const start = Date.parse(interval.start);
      const end = Date.parse(interval.end);
      firstStart = Math.min(firstStart, start);
      if (!finalSpell || finalSpell.end < end) finalSpell = { start, end };
    }
    claims.set(record.path, {
      ...record,
      date,
      next: intent.record.next.slice(0, 512),
      ...(intent.record.priorRecordSha256 && {
        priorRecordSha256: intent.record.priorRecordSha256,
      }),
      digest,
      identity,
      sessionId,
      ...(intent.retirement?.predecessor && {
        predecessor: intent.retirement.predecessor,
      }),
      ...(finalSpell && { measured: { firstStart, finalSpell } }),
    });
  }
  return claims;
}

export function withFinishContinuation<T>(
  stateRoot: string,
  target: Target,
  listId: string,
  matches: (receipt: Receipt) => boolean,
  run: (receipt?: Receipt) => Promise<T>,
) {
  return withFinishDatabase(stateRoot, false, async (database) => {
    if (!database) return run();
    const rows = database
      .prepare(`
      SELECT * FROM revisions WHERE target = ? AND task_list = ?
        AND phase = 'done' AND current = 1
    `)
      .iterate(targetKey(target), listId);
    const clock = clockStore(database);
    const effort = inspectEffort(
      database,
      targetKey(target),
      undefined,
      clock.observedPlans(undefined, true),
    );
    for (const row of rows) {
      const receipt = clockReceipt(
        readStored(row).receipt,
        clock,
        database,
        effort,
      );
      if (matches(receipt)) return run(receipt);
    }
    return run();
  });
}
