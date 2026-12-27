import { z } from "zod";
import { isDoDate } from "../tasks/do-date.js";

const minute = 60_000;
const day = 24 * 60 * minute;
export const finishDateSchema = z.iso
  .date()
  .refine(
    (value) => value >= "0001-01-01" && isDoDate(value),
    "Expected a real YYYY-MM-DD date",
  );
const ref = z
  .string()
  .min(1)
  .max(512)
  .refine((value) => value === value.trim() && !/\p{Cc}/u.test(value));
const maxActivityMinutes = 7 * 24 * 60;
const maxCivilDayMinutes = 25 * 60;
const plannedMinutes = z.number().positive().max(maxActivityMinutes);
const dailyMinutes = z.number().nonnegative().max(maxCivilDayMinutes);
const maxIntervals = 128;
const timezone = z
  .string()
  .max(128)
  .refine((value) => {
    if (/^[+-]/u.test(value)) return false;
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Expected a named timezone");

export const finishInstantSchema = z
  .union([
    z.iso.datetime({ offset: true, precision: -1 }),
    z.iso.datetime({ offset: true }),
  ])
  .refine((value) => {
    return (
      value >= "0001-01-01" &&
      !value.endsWith("-00:00") &&
      !/[+-](?:1[5-9]|2[0-3]):|[+-]14:(?!00$)/u.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      !/\.\d{4}/u.test(value)
    );
  }, "Expected a timestamp with a known offset and at most milliseconds");

const endpoints = {
  start: finishInstantSchema,
  end: finishInstantSchema,
  timezone,
};
const elapsedMinutes = ({ start, end }: { start: string; end: string }) =>
  (Date.parse(end) - Date.parse(start)) / minute;
const plausibleInterval = (span: { start: string; end: string }) => {
  const duration = elapsedMinutes(span);
  return duration > 0 && duration <= maxCivilDayMinutes;
};

const interval = z
  .strictObject(endpoints)
  .refine(
    plausibleInterval,
    "Expected an ordered interval of at most 25 hours",
  );
const measuredInterval = z
  .strictObject({
    ...endpoints,
    evidence: z.strictObject({ source: z.enum(["timer", "observed"]), ref }),
  })
  .refine(
    plausibleInterval,
    "Expected an ordered interval of at most 25 hours",
  );

function totalMinutes(spans: readonly { start: string; end: string }[]) {
  return spans.reduce((total, span) => total + elapsedMinutes(span), 0);
}
const plausibleTotal = (spans: readonly { start: string; end: string }[]) =>
  totalMinutes(spans) <= maxActivityMinutes;

const splitIntervals = z
  .array(interval)
  .min(1)
  .max(maxIntervals)
  .refine(plausibleTotal, "Expected at most one week of intervals");

const planBasisSchema = z.enum(["override", "history", "workload", "default"]);
const schedulingPlans = [
  z.strictObject({
    kind: z.literal("minutes"),
    date: finishDateSchema,
    minutes: plannedMinutes.min(1),
    basis: planBasisSchema,
  }),
  z.strictObject({
    kind: z.literal("intervals"),
    basis: planBasisSchema.optional(),
    intervals: splitIntervals.refine(
      (spans) => totalMinutes(spans) >= 1,
      "Expected at least one planned minute",
    ),
  }),
] as const;
export const schedulingPlanSchema = z.discriminatedUnion(
  "kind",
  schedulingPlans,
);
export const plannedSchema = z.discriminatedUnion("kind", [
  ...schedulingPlans,
  z.strictObject({ kind: z.literal("historical-unknown") }),
]);

export const storedPlanSchema = plannedSchema.nullable();

const unplaced = {
  date: finishDateSchema,
  timezone,
  minutes: dailyMinutes,
  overlap: z.enum(["disjoint", "uncertain"]).optional(),
};
const anchors = z
  .strictObject({ ...endpoints, startRef: ref, endRef: ref })
  .refine(
    (pair) => plausibleInterval(pair) && pair.startRef !== pair.endRef,
    "Expected distinct ordered event anchors at most 25 hours apart",
  );
export const actualSchema = z.union([
  z.strictObject({
    kind: z.literal("measured"),
    intervals: z
      .array(measuredInterval)
      .min(1)
      .max(maxIntervals)
      .refine(
        plausibleTotal,
        "Expected at most one week of measured intervals",
      ),
  }),
  z.strictObject({ kind: z.literal("reported"), ...unplaced, ownerTurn: ref }),
  z.strictObject({
    kind: z.literal("estimated"),
    ...unplaced,
    basis: z.strictObject({
      source: z.enum(["owner", "comparison", "workload"]),
      ref,
    }),
  }),
  z.strictObject({
    kind: z.literal("estimated"),
    basis: z.strictObject({
      source: z.literal("codex-events"),
      anchors: z
        .array(anchors)
        .min(1)
        .max(maxIntervals)
        .refine(plausibleTotal, "Expected at most one week of event anchors"),
      inactive: z.array(interval).max(maxIntervals),
    }),
  }),
  z.strictObject({
    kind: z.literal("estimated"),
    basis: z.strictObject({
      source: z.literal("retrospective"),
      ref,
      intervals: splitIntervals,
    }),
  }),
  z.strictObject({
    kind: z.literal("unknown"),
    date: finishDateSchema.optional(),
  }),
]);

export const effortSchema = z.strictObject({
  activityId: ref,
  plan: plannedSchema.optional(),
  actual: actualSchema,
});

export type ZonedInterval = z.infer<typeof interval>;
export type Planned = z.infer<typeof plannedSchema>;
export type Actual = z.infer<typeof actualSchema>;
export type Effort = z.infer<typeof effortSchema>;

export function parseEffort(input: unknown): Effort {
  return effortSchema.parse(input);
}

type CountedInterval = ZonedInterval &
  (
    | { kind: "planned"; activityId: string }
    | {
        kind: "measured";
        activityId: string;
        evidence: z.infer<typeof measuredInterval>["evidence"];
      }
    | {
        kind: "estimated";
        activityId: string;
        startRef: string;
        endRef: string;
      }
    | {
        kind: "estimated";
        activityId: string;
        ref: string;
      }
  );
type UnplacedTime = Extract<Actual, { minutes: number }> & {
  activityId: string;
};
type Ambiguity =
  | { reason: "interval-overlap"; claim: CountedInterval }
  | { reason: "unplaced-overlap"; claim: UnplacedTime };

export type EffortSummary = {
  plannedMinutes: number;
  measuredMinutes: number;
  reportedMinutes: number;
  estimatedMinutes: number;
  unknownCount: number;
  intervals: CountedInterval[];
  unplaced: UnplacedTime[];
  ambiguities: Ambiguity[];
};

const byStart = (left: ZonedInterval, right: ZonedInterval) =>
  Date.parse(left.start) - Date.parse(right.start);

function subtractInactivity(
  pair: z.infer<typeof anchors>,
  gaps: readonly ZonedInterval[],
): Array<z.infer<typeof anchors>> {
  const end = Date.parse(pair.end);
  let cursor = Date.parse(pair.start);
  const slices: Array<z.infer<typeof anchors>> = [];
  for (const gap of gaps) {
    const gapStart = Date.parse(gap.start);
    const gapEnd = Date.parse(gap.end);
    if (gapStart >= end) break;
    if (gapEnd <= cursor) continue;
    if (gapStart > cursor) {
      slices.push({
        ...pair,
        start: new Date(cursor).toISOString(),
        end: new Date(gapStart).toISOString(),
      });
    }
    cursor = Math.max(cursor, gapEnd);
  }
  if (cursor < end) {
    slices.push({
      ...pair,
      start: new Date(cursor).toISOString(),
      end: pair.end,
    });
  }
  return slices;
}

function countIntervals(
  intervals: CountedInterval[],
  summary: EffortSummary,
): void {
  intervals.sort(byStart);
  let precedingEnd = Number.NEGATIVE_INFINITY;
  for (const [index, claim] of intervals.entries()) {
    const start = Date.parse(claim.start);
    const end = Date.parse(claim.end);
    const next = intervals[index + 1];
    if (precedingEnd > start || (next && end > Date.parse(next.start))) {
      summary.ambiguities.push({ reason: "interval-overlap", claim });
    } else {
      summary.intervals.push(claim);
      summary[`${claim.kind}Minutes`] += (end - start) / minute;
    }
    precedingEnd = Math.max(precedingEnd, end);
  }
}

export function civilDateIn(timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (at: number) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(at).map(({ type, value }) => [type, value]),
    );
    return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}`;
  };
}

export function intervalDays({ start, end, timezone }: ZonedInterval) {
  const dateInZone = civilDateIn(timezone);
  return [
    dateInZone(Date.parse(start)),
    dateInZone(Date.parse(end) - 1),
  ] as const;
}

function onClaimDate(
  claim: UnplacedTime,
  timed: readonly CountedInterval[],
): boolean {
  const dateUtc = Date.parse(claim.date);
  let dateInZone: ReturnType<typeof civilDateIn> | undefined;
  return timed.some((span) => {
    const { start, end } = span;
    const from = Date.parse(start);
    const through = Date.parse(end) - 1;
    if (from >= dateUtc + 2 * day || through < dateUtc - day) return false;
    dateInZone ??= civilDateIn(claim.timezone);
    return dateInZone(from) <= claim.date && claim.date <= dateInZone(through);
  });
}

function possibleSameDay(left: UnplacedTime, right: UnplacedTime): boolean {
  if (left.timezone === right.timezone) return left.date === right.date;
  return Math.abs(Date.parse(left.date) - Date.parse(right.date)) <= 2 * day;
}

export function summarizeEffort(entries: readonly Effort[]): EffortSummary {
  const summary: EffortSummary = {
    plannedMinutes: 0,
    measuredMinutes: 0,
    estimatedMinutes: 0,
    reportedMinutes: 0,
    unknownCount: 0,
    intervals: [],
    unplaced: [],
    ambiguities: [],
  };
  const booked: CountedInterval[] = [];
  const elapsed: CountedInterval[] = [];
  const unplacedClaims: UnplacedTime[] = [];
  for (const { activityId, plan, actual } of entries) {
    if (plan?.kind === "minutes") summary.plannedMinutes += plan.minutes;
    if (plan?.kind === "intervals") {
      for (const slice of plan.intervals) {
        booked.push({ ...slice, kind: "planned", activityId });
      }
    }
    if (actual.kind === "unknown") {
      summary.unknownCount++;
    } else if (actual.kind === "measured") {
      for (const slice of actual.intervals) {
        elapsed.push({ ...slice, kind: "measured", activityId });
      }
    } else if ("minutes" in actual) {
      unplacedClaims.push({ ...actual, activityId });
    } else if (actual.basis.source === "retrospective") {
      for (const slice of actual.basis.intervals) {
        elapsed.push({
          ...slice,
          kind: "estimated",
          activityId,
          ref: actual.basis.ref,
        });
      }
    } else {
      const gaps = [...actual.basis.inactive].sort(byStart);
      for (const pair of actual.basis.anchors) {
        for (const slice of subtractInactivity(pair, gaps)) {
          elapsed.push({ ...slice, kind: "estimated", activityId });
        }
      }
    }
  }
  countIntervals(booked, summary);
  countIntervals(elapsed, summary);
  for (const claim of unplacedClaims) {
    const uncertain =
      claim.overlap === "uncertain" ||
      (claim.overlap !== "disjoint" &&
        claim.minutes > 0 &&
        (onClaimDate(claim, elapsed) ||
          unplacedClaims.some(
            (other) =>
              other !== claim &&
              other.minutes > 0 &&
              possibleSameDay(claim, other),
          )));
    if (uncertain) {
      summary.ambiguities.push({ reason: "unplaced-overlap", claim });
    } else {
      summary.unplaced.push(claim);
      summary[`${claim.kind}Minutes`] += claim.minutes;
    }
  }
  return summary;
}

const workloadDefaults = {
  lecture: { minutes: 90, unitMinutes: 45 },
  tutorial: { minutes: 60, unitMinutes: 12 },
  "past-assessment": { minutes: 120, unitMinutes: 30 },
  "final-review": { minutes: 30, unitMinutes: 30 },
  cheatsheet: { minutes: 90, unitMinutes: 20 },
  assignment: { minutes: 120, unitMinutes: 35 },
  "research-learning": { minutes: 60, unitMinutes: 30 },
  "research-exercises": { minutes: 75, unitMinutes: 20 },
  "research-rehearsal": { minutes: 45, unitMinutes: 15 },
  "research-writing": { minutes: 90, unitMinutes: 30 },
  miscellaneous: { minutes: 30, unitMinutes: 15 },
};

export const activityKindSchema = z.enum(
  Object.keys(workloadDefaults) as Array<keyof typeof workloadDefaults>,
);

export const workloadSchema = z
  .number()
  .positive()
  .max(maxActivityMinutes / 45);

export const planEstimateSchema = z.strictObject({
  kind: activityKindSchema,
  date: finishDateSchema,
  ownerMinutes: plannedMinutes.optional(),
  workload: workloadSchema.optional(),
});

const planInput = planEstimateSchema.extend({
  history: z
    .array(
      z.strictObject({
        kind: activityKindSchema,
        date: finishDateSchema,
        minutes: z.number().nonnegative().max(maxActivityMinutes),
        workload: workloadSchema.optional(),
        evidence: z.enum([
          "measured",
          "reported",
          "estimated",
          "unknown",
          "planned",
        ]),
      }),
    )
    .optional(),
});

export type PlanInput = z.infer<typeof planInput>;

function roundedMinutes(value: number): number {
  return Math.max(1, Math.round(value));
}

function medianMinutes(entries: readonly number[]): number | undefined {
  const sorted = [...entries].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted[middle - 1];
  if (upper === undefined) return undefined;
  const median =
    sorted.length % 2 || lower === undefined
      ? upper
      : lower + (upper - lower) / 2;
  return roundedMinutes(median);
}

export function defaultPlan(
  input: PlanInput,
): Extract<Planned, { kind: "minutes" }> {
  const {
    kind,
    date,
    ownerMinutes,
    workload,
    history = [],
  } = planInput.parse(input);
  const plan = { kind: "minutes", date } as const;
  if (ownerMinutes !== undefined)
    return {
      ...plan,
      minutes: roundedMinutes(ownerMinutes),
      basis: "override",
    };
  const target = Date.parse(date);
  const defaults = workloadDefaults[kind];
  const workloadMinutes =
    workload === undefined ? undefined : workload * defaults.unitMinutes;
  const comparable = { actuals: [] as number[], plans: [] as number[] };
  const unscoped = { actuals: [] as number[], plans: [] as number[] };
  for (const entry of history) {
    const age = target - Date.parse(entry.date);
    if (entry.kind !== kind || entry.minutes <= 0 || age <= 0) continue;
    let cohort = comparable;
    let minutes = entry.minutes;
    if (workload !== undefined) {
      if (entry.workload === undefined) {
        if (
          workloadMinutes === undefined ||
          entry.minutes < workloadMinutes / 1.5 ||
          entry.minutes > workloadMinutes * 1.5
        )
          continue;
        cohort = unscoped;
      } else {
        const scale = workload / entry.workload;
        if (scale < 0.5 || scale > 2) continue;
        minutes = Math.min(maxActivityMinutes, entry.minutes * scale);
      }
    }
    if (
      age <= 365 * day &&
      (entry.evidence === "measured" || entry.evidence === "reported")
    )
      cohort.actuals.push(minutes);
    if (entry.evidence === "planned") cohort.plans.push(minutes);
  }
  const median = ({ actuals, plans }: typeof comparable) =>
    medianMinutes(actuals.length >= 3 ? actuals : plans);
  const historicalMinutes = median(comparable) ?? median(unscoped);
  if (historicalMinutes !== undefined)
    return { ...plan, minutes: historicalMinutes, basis: "history" };
  if (workloadMinutes !== undefined) {
    return {
      ...plan,
      minutes: roundedMinutes(workloadMinutes),
      basis: "workload",
    };
  }
  return { ...plan, minutes: defaults.minutes, basis: "default" };
}
