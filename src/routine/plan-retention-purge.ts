import { calendarDaysBetween } from "./offering-calendar-day.js";
import type { RetentionPurge } from "./types.js";

const SESSION_RETENTION_DAYS = 7;
const REPORT_RETENTION_DAYS = 30;

export function planRetentionPurge(input: {
  today: string;
  sessionDates: readonly string[];
  reportDates: readonly string[];
}): RetentionPurge {
  return {
    sessions: expired(input.sessionDates, input.today, SESSION_RETENTION_DAYS),
    reports: expired(input.reportDates, input.today, REPORT_RETENTION_DAYS),
  };
}

function expired(
  dates: readonly string[],
  today: string,
  retentionDays: number,
): string[] {
  return dates
    .filter((date) => calendarDaysBetween(date, today) > retentionDays)
    .sort();
}
