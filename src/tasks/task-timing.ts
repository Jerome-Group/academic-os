import { z } from "zod";
import { sha256 } from "../checksum.js";
import {
  type Actual,
  activityKindSchema,
  actualSchema,
  schedulingPlanSchema,
  workloadSchema,
  type ZonedInterval,
} from "../finish/time.js";
import { OperationalError } from "../operational-error.js";
import { parseTransportJson } from "../operations/parse-transport-json.js";
import type { TaskOperation } from "./types.js";

export const nativeTaskEditor =
  "Use signed-in Chrome on the originating machine first via computer use. Try the Mac mini only if that editor is unavailable. After an uncertain save, reread the same Task before another edit.";

const taskTimingSchema = z.strictObject({
  kind: activityKindSchema.optional(),
  workload: workloadSchema.optional(),
  plan: schedulingPlanSchema.optional(),
  actual: actualSchema.optional(),
});

export type TaskTiming = z.infer<typeof taskTimingSchema>;

export function taskTimingDigest(timing?: TaskTiming): string {
  return sha256(JSON.stringify(timing ?? {}));
}

export function parseTaskTiming(
  value?: string | Uint8Array,
  input = "timing_json",
): TaskTiming | undefined {
  if (value === undefined) return;
  try {
    return taskTimingSchema.parse(
      parseTransportJson(
        typeof value === "string" ? Buffer.from(value) : value,
      ),
    );
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      `Supply ${input} with valid Finish kind, workload, plan or actual fields.`,
    );
  }
}

function plannedTaskDay(plan: NonNullable<TaskTiming["plan"]>): string {
  if (plan.kind === "minutes") return plan.date;
  return firstTaskDay(plan.intervals);
}

function firstTaskDay(intervals: readonly ZonedInterval[]): string {
  const [first] = [...intervals].sort(
    (left, right) => Date.parse(left.start) - Date.parse(right.start),
  );
  if (!first) throw new Error("An interval plan requires a start.");
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: first.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(first.start));
}

export function actualTaskDay(actual: Actual | undefined): string | undefined {
  if (!actual) return;
  if ("date" in actual) return actual.date;
  if (actual.kind === "measured") return firstTaskDay(actual.intervals);
  if (actual.kind === "estimated") {
    if (actual.basis.source === "codex-events")
      return firstTaskDay(actual.basis.anchors);
    if (actual.basis.source === "retrospective")
      return firstTaskDay(actual.basis.intervals);
  }
}

export function taskTimingOperation(
  operation: TaskOperation,
  timing: TaskTiming | undefined,
): TaskOperation {
  if (!timing) return operation;
  if (
    operation.name === "cancel" ||
    (operation.name === "complete" &&
      (timing.plan !== undefined || timing.workload !== undefined)) ||
    (operation.name !== "complete" && timing.actual !== undefined) ||
    (operation.name === "change" &&
      timing.workload !== undefined &&
      operation.doDate === undefined &&
      timing.plan === undefined)
  )
    throw new OperationalError(
      "invalid-arguments",
      "Supply planned timing for creation or rescheduling and actual timing for completion.",
    );
  if (timing.plan === undefined || operation.name === "complete")
    return operation;
  const day = plannedTaskDay(timing.plan);
  if (operation.doDate !== undefined && day !== operation.doDate)
    throw new OperationalError(
      "invalid-arguments",
      "The planned first slot must start on the requested do-date.",
    );
  return { ...operation, doDate: day };
}
