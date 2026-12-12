import type { LaunchdJobDescription } from "../launchd/index.js";

export const OPERATIONS_SERVER_LAUNCHD_JOB_NAME = "operations-server";

export function describeOperationsServerLaunchdJob(input: {
  nodePath: string;
  serverModulePath: string;
  configPath: string;
  logPath: string;
}): LaunchdJobDescription {
  return {
    name: OPERATIONS_SERVER_LAUNCHD_JOB_NAME,
    programArguments: [
      input.nodePath,
      input.serverModulePath,
      input.configPath,
    ],
    schedule: { kind: "keep-alive" },
    standardOutPath: input.logPath,
    standardErrorPath: input.logPath,
  };
}
