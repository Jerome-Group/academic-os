import { z } from "zod";
import {
  type Effort,
  type Planned,
  summarizeEffort,
  type ZonedInterval,
} from "./time.js";

export const maximumClockSlots = 128;

const minute = 60_000;
const civilDay = 24 * 60 * minute;
const nativeMinute = z.iso.datetime({ offset: true, precision: -1 });

function localMinute(instant: number, timezone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      calendar: "iso8601",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function inEditableZone(span: ZonedInterval) {
  try {
    if (/^[+-]/u.test(span.timezone)) return false;
    const start = Date.parse(span.start);
    const end = Date.parse(span.end);
    const day = span.start.slice(0, 10);
    const endDay = span.end.slice(0, 10);
    const localStart = localMinute(start, span.timezone);
    const localEnd = localMinute(end, span.timezone);
    return (
      day >= "0001-01-01" &&
      start < end &&
      (endDay === day
        ? localStart < localEnd
        : Date.parse(endDay) - Date.parse(day) === civilDay &&
          localEnd.slice(11) < localStart.slice(11)) &&
      localStart === `${span.start.slice(0, 16)}:00` &&
      localEnd === `${span.end.slice(0, 16)}:00` &&
      ![start, end].some((at) => {
        const earlier = at - 13 * 60 * minute;
        const later = at + 13 * 60 * minute;
        const earlyOffset =
          Date.parse(`${localMinute(earlier, span.timezone)}Z`) - earlier;
        const lateOffset =
          Date.parse(`${localMinute(later, span.timezone)}Z`) - later;
        const shift = earlyOffset - lateOffset;
        return (
          shift > 0 &&
          [at - shift, at + shift].some(
            (candidate) =>
              localMinute(candidate, span.timezone) ===
              localMinute(at, span.timezone),
          )
        );
      })
    );
  } catch {
    return false;
  }
}

export const nativeIntervalSchema = z
  .strictObject({
    start: nativeMinute,
    end: nativeMinute,
    timezone: z.string().min(1).max(128),
  })
  .refine(
    inEditableZone,
    "Expected unambiguous native editor minutes on one day or an overnight span",
  );

export type NativeInterval = z.infer<typeof nativeIntervalSchema>;

export function nativeDay(interval: NativeInterval) {
  return interval.start.slice(0, 10);
}

export function sameNativeInterval(
  left: NativeInterval | null,
  right: NativeInterval | null,
): boolean {
  return left === null || right === null
    ? left === right
    : left.timezone === right.timezone &&
        Date.parse(left.start) === Date.parse(right.start) &&
        Date.parse(left.end) === Date.parse(right.end);
}

function offsetMinute(at: number, timezone: string) {
  const local = localMinute(at, timezone);
  const offset = (Date.parse(`${local}Z`) - at) / minute;
  const absolute = Math.abs(offset);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");
  return `${local.slice(0, 16)}${offset < 0 ? "-" : "+"}${hours}:${minutes}`;
}

function nativeInterval(span: ZonedInterval): NativeInterval | undefined {
  const { timezone } = span;
  const start = Math.floor(Date.parse(span.start) / minute) * minute;
  const end = Math.floor(Date.parse(span.end) / minute) * minute;
  const result = nativeIntervalSchema.safeParse({
    start: offsetMinute(start, timezone),
    end: offsetMinute(end, timezone),
    timezone,
  });
  return result.success ? result.data : undefined;
}

type ClockCandidate =
  | { interval: NativeInterval }
  | { date: string; minutes: number; preserveDuration?: true };

export type ClockRequirement = {
  grade: "planned" | "measured" | "estimated" | "reported" | "unknown";
  slots: ClockCandidate[];
  limitation?:
    | "missing-actual-interval"
    | "ambiguous-intervals"
    | "unsupported-native-interval";
};

export function clockRequirement(
  effort: Effort,
  scheduling: boolean,
  plan: Planned | null,
  requestedDay?: string,
  preserveDuration = false,
  establishedSlots: readonly NativeInterval[] = [],
): ClockRequirement {
  if (scheduling && plan?.kind === "minutes") {
    if (!preserveDuration && !Number.isInteger(plan.minutes))
      return {
        grade: "planned",
        slots: [],
        limitation: "unsupported-native-interval",
      };
    return {
      grade: "planned",
      slots: [
        {
          date: requestedDay ?? plan.date,
          minutes: plan.minutes,
          ...(preserveDuration && { preserveDuration: true }),
        },
      ],
    };
  }
  const grade = scheduling ? "planned" : effort.actual.kind;
  const relevant = summarizeEffort([effort]);
  const slots = relevant.intervals.filter(({ kind }) => kind === grade);
  if (relevant.ambiguities.some(({ claim }) => claim.kind === grade))
    return { grade, slots: [], limitation: "ambiguous-intervals" };
  if (!slots.length)
    return { grade, slots: [], limitation: "missing-actual-interval" };
  const boundaries = new Set(
    establishedSlots.flatMap(({ start, end, timezone }) =>
      [start, end].map((at) => `${timezone}:${Date.parse(at)}`),
    ),
  );
  const runs: [ZonedInterval, ...ZonedInterval[]][] = [];
  for (const slot of slots) {
    const run = runs.at(-1);
    const prior = run?.at(-1);
    const start = Date.parse(slot.start);
    if (
      run &&
      prior &&
      prior.timezone === slot.timezone &&
      Date.parse(prior.end) === start &&
      !boundaries.has(`${slot.timezone}:${Math.floor(start / minute) * minute}`)
    ) {
      run.push(slot);
    } else {
      runs.push([slot]);
    }
  }
  if (runs.length > maximumClockSlots)
    return { grade, slots: [], limitation: "unsupported-native-interval" };
  const editable = runs.flatMap((run) => {
    const [first] = run;
    const merged = nativeInterval({
      ...first,
      end: run.at(-1)?.end ?? first.end,
    });
    return merged || run.length === 1 ? [merged] : run.map(nativeInterval);
  });
  if (
    editable.length > maximumClockSlots ||
    editable.some((slot) => slot === undefined) ||
    (requestedDay !== undefined &&
      editable[0] &&
      nativeDay(editable[0]) !== requestedDay)
  )
    return { grade, slots: [], limitation: "unsupported-native-interval" };
  return {
    grade,
    slots: editable.flatMap((interval) => (interval ? [{ interval }] : [])),
  };
}

function duration(interval: NativeInterval) {
  return (Date.parse(interval.end) - Date.parse(interval.start)) / minute;
}

export function matchesClockCandidate(
  candidate: ClockCandidate,
  interval: NativeInterval,
  before: NativeInterval | null,
) {
  return "interval" in candidate
    ? sameNativeInterval(candidate.interval, interval)
    : nativeDay(interval) === candidate.date &&
        duration(interval) ===
          (candidate.preserveDuration && before
            ? duration(before)
            : candidate.minutes);
}
