import { isAbsolute } from "node:path";

import { launchdJobTarget } from "./launchd-job-target.js";
import { renderLaunchdPlist } from "./render-launchd-plist.js";
import type {
  LaunchdCalendarIntervalSchedule,
  LaunchdJobDescription,
  LaunchdJobPlan,
} from "./types.js";

export function planLaunchdJob(input: {
  description: LaunchdJobDescription;
  hostTimeZone: string;
  homeDirectory: string;
  uid: number;
}): LaunchdJobPlan {
  const { description } = input;
  const target = launchdJobTarget({
    name: description.name,
    homeDirectory: input.homeDirectory,
    uid: input.uid,
  });
  assertAbsolutePaths(target.label, [
    ...description.programArguments,
    description.standardOutPath,
    description.standardErrorPath,
  ]);
  if (description.executableSearchPath !== undefined) {
    assertAbsolutePaths(
      target.label,
      description.executableSearchPath.split(":"),
    );
  }
  if (description.schedule.kind === "calendar-interval") {
    const months = description.schedule.firstOfMonths;
    if (
      months &&
      (!months.length ||
        new Set(months).size !== months.length ||
        months.some((m) => !Number.isInteger(m) || m < 1 || m > 12))
    ) {
      throw new Error("Use distinct calendar months from 1 through 12.");
    }
    assertRealTimeOfDay(target.label, description.schedule);
    assertPinnedTimeZone(
      target.label,
      description.schedule,
      input.hostTimeZone,
    );
  }
  if (
    description.schedule.kind === "interval" &&
    (!Number.isSafeInteger(description.schedule.seconds) ||
      description.schedule.seconds < 1)
  ) {
    throw new Error(
      `${target.label} requires a positive integer interval in seconds.`,
    );
  }
  const job = {
    programArguments: description.programArguments,
    ...(description.executableSearchPath === undefined
      ? {}
      : { executableSearchPath: description.executableSearchPath }),
    schedule: description.schedule,
    runAtLoad: description.schedule.kind === "keep-alive",
    standardOutPath: description.standardOutPath,
    standardErrorPath: description.standardErrorPath,
  };
  return {
    ...target,
    ...job,
    plist: renderLaunchdPlist({ label: target.label, ...job }),
  };
}

function assertAbsolutePaths(label: string, paths: string[]): void {
  if (paths.some((path) => !isAbsolute(path))) {
    throw new Error(`Every path in ${label} must be absolute.`);
  }
}

function assertRealTimeOfDay(
  label: string,
  schedule: LaunchdCalendarIntervalSchedule,
): void {
  if (!isClockTime(schedule.hour, 23) || !isClockTime(schedule.minute, 59)) {
    throw new Error(
      `${label} must run at a real time of day; received ${schedule.hour}:${schedule.minute}.`,
    );
  }
}

function assertPinnedTimeZone(
  label: string,
  schedule: LaunchdCalendarIntervalSchedule,
  hostTimeZone: string,
): void {
  if (hostTimeZone !== schedule.timeZone) {
    throw new Error(
      `${label} requires the Mac timezone to be ${schedule.timeZone}; this host is ${hostTimeZone}.`,
    );
  }
}

function isClockTime(value: number, maximum: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= maximum;
}
