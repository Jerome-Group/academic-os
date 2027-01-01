#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { authorized } from "../dist/src/dashboard/selection.js";
import { installLaunchdJob } from "../dist/src/launchd/index.js";
import {
  planOrRemoveLaunchdJob,
  writeLaunchdJobPreview,
} from "./launchd-installer-cli.mjs";

const jobName = "materials-refresh";
const runner = fileURLToPath(
  new URL("../dist/src/routine/materials-refresh.js", import.meta.url),
);
const { removed, dryRun, plan } = await planOrRemoveLaunchdJob({
  surface: "Material checks",
  jobName,
  usage:
    "Use --config <absolute-path> [--storage-policy <absolute-path>] [--dry-run] or --remove",
  async describeJob(path) {
    await authorized(path);
    return {
      name: jobName,
      programArguments: [process.execPath, runner, path],
      schedule: { kind: "interval", seconds: 1800 },
      standardOutPath: "/dev/null",
      standardErrorPath: "/dev/null",
    };
  },
});
if (removed) console.log("Removed", removed.label);
else if (dryRun)
  writeLaunchdJobPreview("materials refresh", plan, {
    startInterval: plan.schedule.seconds,
  });
else {
  await installLaunchdJob(plan);
  console.log("Installed", plan.label);
}
