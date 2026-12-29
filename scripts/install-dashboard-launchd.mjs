#!/usr/bin/env node
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dashboardPort } from "../dist/src/dashboard/server.js";
import { configuration } from "../dist/src/dashboard/snapshot.js";
import { installLaunchdJob } from "../dist/src/launchd/index.js";
import {
  planOrRemoveLaunchdJob,
  writeLaunchdJobPreview,
} from "./launchd-installer-cli.mjs";

const name = "dashboard";
const runner = fileURLToPath(
  new URL("../dist/src/dashboard/launchd-runner.js", import.meta.url),
);
const usage =
  "Usage: node scripts/install-dashboard-launchd.mjs --config <absolute-path> [--storage-policy <absolute-path>] [--dry-run] | --remove";
try {
  const { removed, dryRun, plan } = await planOrRemoveLaunchdJob({
    surface: "Dashboard",
    jobName: name,
    usage,
    async describeJob(path) {
      await access(runner);
      await configuration(path);
      return {
        name,
        programArguments: [process.execPath, runner, path],
        schedule: { kind: "keep-alive" },
        standardOutPath: "/dev/null",
        standardErrorPath: "/dev/null",
      };
    },
  });
  if (removed) process.stdout.write(`Removed ${removed.label}.\n`);
  else if (dryRun) writeLaunchdJobPreview(name, plan, { port: dashboardPort });
  else {
    await installLaunchdJob(plan);
    process.stdout.write(`Installed ${plan.label} at ${plan.plistPath}.\n`);
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : usage}\n`);
  process.exitCode = 1;
}
