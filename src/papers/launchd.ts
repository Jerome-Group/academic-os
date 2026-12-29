import type { LaunchdJobDescription } from "../launchd/types.js";
import { quarterlyMonths } from "./run.js";

export const jobName = "papers";
export function describePaperJob(
  node: string,
  runner: string,
  config: string,
): LaunchdJobDescription {
  return {
    name: jobName,
    programArguments: [node, runner, config],
    schedule: {
      kind: "calendar-interval",
      timeZone: "Asia/Singapore",
      hour: 10,
      minute: 15,
      firstOfMonths: quarterlyMonths,
    },
    standardOutPath: "/dev/null",
    standardErrorPath: "/dev/null",
  };
}
