import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { sameNativeInterval } from "./clock-interval.js";
import type { FinishForecast } from "./request.js";
import {
  activityKindSchema,
  actualSchema,
  civilDateIn,
  defaultPlan,
  type Effort,
  type EffortSummary,
  finishDateSchema,
  intervalDays,
  type PlanInput,
  type Planned,
  plannedSchema,
  storedPlanSchema,
  summarizeEffort,
  workloadSchema,
  type ZonedInterval,
} from "./time.js";

type Row = Record<string, SQLOutputValue>;

export function text(row: Row, field: string): string {
  const value = row[field];
  if (typeof value !== "string")
    throw new Error("Invalid Finish journal entry.");
  return value;
}

export function integer(row: Row, field: string): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid Finish journal counter.");
  return value;
}

function json(value: string): unknown {
  return JSON.parse(value);
}

export function effortActivityId(
  target: string,
  session: string,
  activity: string,
) {
  return JSON.stringify([JSON.parse(target), session, activity]);
}

function readEntry(row: Row) {
  const target = text(row, "target");
  const session = text(row, "session");
  const taskList = row.task_list;
  const taskId = row.task_id;
  const action = text(row, "action");
  if (
    (action !== "commit" && action !== "plan") ||
    !(
      (taskList === null && taskId === null) ||
      (typeof taskList === "string" && typeof taskId === "string")
    )
  )
    throw new Error("Invalid Finish journal effort entry.");
  return {
    target,
    session,
    current: row.current === 1,
    activityId: effortActivityId(target, session, text(row, "activity")),
    date: finishDateSchema.parse(row.date),
    kind: activityKindSchema.parse(row.kind),
    workload:
      row.workload === null ? undefined : workloadSchema.parse(row.workload),
    plan: storedPlanSchema.parse(json(text(row, "plan"))),
    actual:
      row.actual === null
        ? ({ kind: "unknown" } as const)
        : actualSchema.parse(json(text(row, "actual"))),
    plannedOnly: action === "plan",
    planOrigin: integer(row, "plan_origin"),
    linked: taskId === null ? undefined : JSON.stringify([taskList, taskId]),
  };
}

function effortEntries(database: DatabaseSync, currentOnly = false) {
  const rows = database
    .prepare(`SELECT target, session, activity, current, plan, plan_origin, task_list, task_id,
                  json_extract(intent, '$.date') AS date,
                  json_extract(intent, '$.kind') AS kind,
                  json_extract(intent, '$.workload') AS workload,
                  json_extract(intent, '$.action') AS action,
                  json_extract(intent, '$.actual') AS actual
              FROM revisions AS r
              WHERE phase = 'done' AND json_type(intent, '$.retirement') IS NULL
                AND (? = 0 OR current = 1) AND revision = (
                SELECT max(revision) FROM revisions
                WHERE phase = 'done' AND target = r.target AND session = r.session AND activity = r.activity
              )
              ORDER BY rowid`)
    .iterate(currentOnly ? 1 : 0);
  return Array.from(rows, readEntry);
}

type Entry = ReturnType<typeof readEntry>;

function unknownPlans(entries: readonly Entry[]) {
  const byOrigin = new Map<
    number,
    Extract<Planned, { kind: "historical-unknown" }>
  >();
  for (const { planOrigin, plan } of entries)
    if (plan?.kind === "historical-unknown") byOrigin.set(planOrigin, plan);
  return byOrigin;
}

function selectPlans(entries: readonly Entry[]): Effort[] {
  const unknownOrigins = unknownPlans(entries);
  const allocated = new Map<string, Entry>();
  for (const entry of entries) {
    if (
      !entry.plan ||
      entry.linked === undefined ||
      unknownOrigins.has(entry.planOrigin)
    )
      continue;
    const previous = allocated.get(entry.linked);
    if (previous === undefined || previous.planOrigin < entry.planOrigin)
      allocated.set(entry.linked, entry);
  }
  return entries.map((entry) => ({
    activityId: entry.activityId,
    actual: entry.actual,
    ...(entry.plan &&
      !unknownOrigins.has(entry.planOrigin) &&
      (entry.linked === undefined || allocated.get(entry.linked) === entry) && {
        plan: entry.plan,
      }),
  }));
}

function minutes(interval: { start: string; end: string }) {
  return (Date.parse(interval.end) - Date.parse(interval.start)) / 60_000;
}

const detailLimit = 100;

function scopeEffort(
  timeline: EffortSummary,
  entries: readonly Entry[],
  selected: readonly Effort[],
) {
  const ids = new Set(entries.map(({ activityId }) => activityId));
  const intervals = timeline.intervals.filter(({ activityId }) =>
    ids.has(activityId),
  );
  const unplaced = timeline.unplaced.filter(({ activityId }) =>
    ids.has(activityId),
  );
  const ambiguities = timeline.ambiguities.filter(({ claim }) =>
    ids.has(claim.activityId),
  );
  const effort: EffortSummary = {
    plannedMinutes: 0,
    measuredMinutes: 0,
    estimatedMinutes: 0,
    reportedMinutes: 0,
    unknownCount: entries.filter(
      ({ actual, plannedOnly }) => !plannedOnly && actual.kind === "unknown",
    ).length,
    intervals: intervals.slice(-detailLimit),
    unplaced: unplaced.slice(-detailLimit),
    ambiguities: ambiguities.slice(-detailLimit),
  };
  for (const { activityId, plan } of selected)
    if (ids.has(activityId) && plan?.kind === "minutes")
      effort.plannedMinutes += plan.minutes;
  for (const interval of intervals)
    effort[`${interval.kind}Minutes`] += minutes(interval);
  for (const claim of unplaced) effort[`${claim.kind}Minutes`] += claim.minutes;
  return {
    effort,
    details: {
      intervals: intervals.length,
      unplaced: unplaced.length,
      ambiguities: ambiguities.length,
    },
  };
}

export function inspectEffort(
  database: DatabaseSync | undefined,
  target: string,
  session?: string,
  observedPlans?: ReadonlyMap<number, Planned>,
  prospective?: { activityId: string; interval: ZonedInterval },
  forecast?: {
    query: FinishForecast;
    native: Iterable<ZonedInterval>;
    replacing?: FinishForecast["replacing"];
  },
) {
  const observedAt = forecast ? Date.now() : undefined;
  const entries = database ? effortEntries(database) : [];
  const selected = selectPlans(
    prospective || observedPlans?.size
      ? entries.map((entry) =>
          prospective?.activityId === entry.activityId
            ? {
                ...entry,
                plan: { kind: "intervals", intervals: [prospective.interval] },
                planOrigin: Number.MAX_SAFE_INTEGER,
              }
            : {
                ...entry,
                plan: observedPlans?.get(entry.planOrigin) ?? entry.plan,
              },
        )
      : entries,
  );
  const timeline = summarizeEffort(selected);
  const scoped = scopeEffort(
    timeline,
    entries.filter(
      (entry) =>
        entry.target === target &&
        (session === undefined || entry.session === session),
    ),
    selected,
  );
  const global = scopeEffort(timeline, entries, selected);
  const historicalPlans = new Map<string, Planned>();
  const missing = unknownPlans(entries);
  if (missing.size > 0)
    for (const { activityId, planOrigin } of entries) {
      const plan = missing.get(planOrigin);
      if (plan) historicalPlans.set(activityId, plan);
    }
  return {
    ...(forecast &&
      observedAt !== undefined && {
        forecast: {
          ...(forecast.query.estimate && {
            estimate: estimateFromHistory(
              forecast.query.estimate,
              target,
              entries,
              observedPlans,
              observedAt,
            ),
          }),
          reservations: reservations(
            database,
            target,
            selected,
            forecast,
            observedAt,
          ),
        },
      }),
    historicalPlans,
    effort: scoped.effort,
    effortDetails: scoped.details,
    globalEffort: global.effort,
    globalEffortDetails: global.details,
    overlappingClocks: {
      planned: new Set(
        timeline.ambiguities.flatMap(({ reason, claim }) =>
          reason === "interval-overlap" && claim.kind === "planned"
            ? [claim.activityId]
            : [],
        ),
      ),
      actual: new Set(
        timeline.ambiguities.flatMap(({ reason, claim }) =>
          reason === "interval-overlap" && claim.kind !== "planned"
            ? [claim.activityId]
            : [],
        ),
      ),
    },
  };
}

export function estimatePlan(
  database: DatabaseSync,
  target: string,
  estimate: Omit<PlanInput, "history">,
  observedPlans: ReadonlyMap<number, Planned>,
) {
  return estimateFromHistory(
    estimate,
    target,
    effortEntries(database, true),
    observedPlans,
    Date.now(),
  );
}

function estimateFromHistory(
  estimate: Omit<PlanInput, "history">,
  target: string,
  allEntries: readonly Entry[],
  observedPlans: ReadonlyMap<number, Planned> | undefined,
  observedAt: number,
) {
  const { date: before, kind } = estimate;
  if (estimate.ownerMinutes !== undefined) return defaultPlan(estimate);
  const dateInUtc = new Date(observedAt).toISOString().slice(0, 10);
  const todayByZone = new Map<string, string>();
  const todayIn = (timezone: string) => {
    const previous = todayByZone.get(timezone);
    if (previous !== undefined) return previous;
    const today = civilDateIn(timezone)(observedAt);
    todayByZone.set(timezone, today);
    return today;
  };
  const eligibleDay = (
    date: string,
    spans: readonly ZonedInterval[],
    timezone?: string,
  ) => {
    if (spans.some(({ end }) => Date.parse(end) > observedAt)) return undefined;
    const zones = new Set(spans.map((span) => span.timezone));
    if (timezone) zones.add(timezone);
    const dates = Array.from(zones, todayIn);
    const today = dates.length ? dates.sort().at(-1) : dateInUtc;
    for (const span of spans) {
      const [, through] = intervalDays(span);
      if (through > date) date = through;
    }
    return today && date <= today && date < before ? date : undefined;
  };
  const dates = new Map<string, { plan?: string; actual?: string }>();
  const entries = allEntries.flatMap((entry) => {
    if (!entry.current) return [];
    const plan = observedPlans?.get(entry.planOrigin) ?? entry.plan;
    const { actual } = entry;
    const actualIntervals =
      actual.kind === "measured"
        ? actual.intervals
        : actual.kind === "estimated" && actual.basis.source === "retrospective"
          ? actual.basis.intervals
          : actual.kind === "estimated" &&
              actual.basis.source === "codex-events"
            ? actual.basis.anchors
            : [];
    const planDate = eligibleDay(
      plan?.kind === "minutes" && plan.date > entry.date
        ? plan.date
        : entry.date,
      plan?.kind === "intervals" ? plan.intervals : [],
    );
    const actualDate = eligibleDay(
      "date" in actual && actual.date && actual.date > entry.date
        ? actual.date
        : entry.date,
      actualIntervals,
      actual.kind === "reported" ? actual.timezone : undefined,
    );
    if (!planDate && !actualDate) return [];
    dates.set(entry.activityId, {
      ...(planDate && { plan: planDate }),
      ...(actualDate && { actual: actualDate }),
    });
    return [entry];
  });
  const selected = selectPlans(
    entries.map((entry) => ({
      ...entry,
      plan: observedPlans?.get(entry.planOrigin) ?? entry.plan,
    })),
  );
  const prior = selected.map(({ activityId, plan, actual }) => ({
    activityId,
    ...(plan && dates.get(activityId)?.plan && { plan }),
    actual: dates.get(activityId)?.actual
      ? actual
      : { kind: "unknown" as const },
  }));
  const timeline = summarizeEffort(prior);
  const ambiguousPlans = new Set<string>();
  const ambiguousActuals = new Set<string>();
  for (const { claim } of timeline.ambiguities) {
    (claim.kind === "planned" ? ambiguousPlans : ambiguousActuals).add(
      claim.activityId,
    );
  }
  const measured = new Map<string, number>();
  const booked = new Map<string, number>();
  for (const interval of timeline.intervals) {
    if (interval.kind === "estimated") continue;
    const totals = interval.kind === "measured" ? measured : booked;
    totals.set(
      interval.activityId,
      (totals.get(interval.activityId) ?? 0) + minutes(interval),
    );
  }
  const reported = new Map(
    timeline.unplaced
      .filter(({ kind }) => kind === "reported")
      .map(({ activityId, minutes }) => [activityId, minutes]),
  );
  const linkedWork = new Map<string, number>();
  for (const { linked, plannedOnly, activityId } of entries) {
    if (linked && !plannedOnly && dates.get(activityId)?.actual)
      linkedWork.set(linked, (linkedWork.get(linked) ?? 0) + 1);
  }
  const effectivePlans = new Map(
    prior.map(({ activityId, plan }) => [activityId, plan]),
  );
  const history: NonNullable<PlanInput["history"]> = [];
  for (const entry of entries) {
    if (entry.target !== target || entry.kind !== kind) continue;
    const { activityId, linked, workload } = entry;
    const observedDates = dates.get(activityId);
    if (!observedDates) continue;
    const context = { kind, ...(workload === undefined ? {} : { workload }) };
    const actual = measured.get(activityId) ?? reported.get(activityId);
    if (
      actual &&
      observedDates.actual &&
      !ambiguousActuals.has(activityId) &&
      (!linked || linkedWork.get(linked) === 1)
    )
      history.push({
        ...context,
        date: observedDates.actual,
        minutes: actual,
        evidence: entry.actual.kind === "measured" ? "measured" : "reported",
      });
    const plan = effectivePlans.get(activityId);
    const explicit =
      (entry.plan?.kind === "intervals" &&
        (entry.plan.basis === undefined || entry.plan.basis === "override")) ||
      (entry.plan?.kind === "minutes" && entry.plan.basis === "override");
    if (!explicit || !observedDates.plan || ambiguousPlans.has(activityId))
      continue;
    const planned =
      plan?.kind === "minutes" ? plan.minutes : booked.get(activityId);
    if (planned)
      history.push({
        ...context,
        date: observedDates.plan,
        minutes: planned,
        evidence: "planned",
      });
  }
  return defaultPlan({ ...estimate, history });
}

function reservations(
  database: DatabaseSync | undefined,
  target: string,
  selected: readonly Effort[],
  {
    query,
    native,
    replacing,
  }: {
    query: FinishForecast;
    native: Iterable<ZonedInterval>;
    replacing?: FinishForecast["replacing"];
  },
  observedAt: number,
) {
  const coverage = query.horizon;
  const replacingActivity = replacing
    ? effortActivityId(target, replacing.sessionId, replacing.activityId)
    : undefined;
  type Span = [start: number, end: number];
  const ranges: Span[] = [];
  const horizonStart = Date.parse(coverage.start);
  const horizonEnd = Date.parse(coverage.end);
  function add({ start, end }: { start: string; end: string }) {
    const first = Math.max(horizonStart, Date.parse(start));
    const last = Math.min(horizonEnd, Date.parse(end));
    if (first < last) ranges.push([first, last]);
  }
  for (const { activityId, plan } of selected) {
    if (plan?.kind !== "intervals") continue;
    const excluded =
      replacing && activityId === replacingActivity
        ? plan.intervals.findIndex((span) =>
            sameNativeInterval(span, replacing.before),
          )
        : -1;
    for (const [index, interval] of plan.intervals.entries())
      if (index !== excluded) add(interval);
  }
  if (database) {
    const holds = database
      .prepare(`
      SELECT plan FROM revisions WHERE current = 1 AND phase <> 'done'
        AND json_extract(plan, '$.kind') = 'intervals'
    `)
      .iterate();
    for (const hold of holds) {
      const plan = plannedSchema.parse(json(text(hold, "plan")));
      if (plan.kind === "intervals") plan.intervals.forEach(add);
    }
  }
  for (const interval of native) add(interval);
  const merged: Span[] = [];
  for (const [start, end] of ranges.sort(([a], [b]) => a - b)) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(end, last[1]);
    else merged.push([start, end]);
  }
  const complete = (!query.replacing || !!replacing) && merged.length <= 1024;
  return {
    complete,
    coverage,
    observedAt: new Date(observedAt).toISOString(),
    ...(complete && replacing && { replacingTaskId: replacing.taskId }),
    busy: complete
      ? merged.map(([start, end]) => ({
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
        }))
      : [],
  };
}
