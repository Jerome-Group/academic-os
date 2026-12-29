#!/usr/bin/env node
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadLocalConfig } from "../dist/src/config/index.js";
import { installLaunchdJob } from "../dist/src/launchd/index.js";
import { resolvePrivateRoots } from "../dist/src/mounted/resolve-private-roots.js";
import { checkShelf } from "../dist/src/papers/catalog.js";
import { describePaperJob, jobName } from "../dist/src/papers/launchd.js";
import {
  planOrRemoveLaunchdJob,
  writeLaunchdJobPreview,
} from "./launchd-installer-cli.mjs";

const runner = fileURLToPath(
  new URL("../dist/src/papers/launchd-runner.js", import.meta.url),
);
const usage =
  "Usage: node scripts/install-papers-launchd.mjs --config <absolute-path> [--storage-policy <absolute-path>] [--dry-run] | --remove";
try {
  const { removed, dryRun, plan } = await planOrRemoveLaunchdJob({
    surface: "Past papers",
    jobName,
    usage,
    async describeJob(path) {
      await access(runner);
      const config = await loadLocalConfig(path);
      if (!config.papers) throw new Error("Configure papers first.");
      const { stateRoot, driveMount } = await resolvePrivateRoots(config);
      await checkShelf(config.papers, driveMount, stateRoot);
      return describePaperJob(process.execPath, runner, path);
    },
  });
  if (removed) process.stdout.write(`Removed ${removed.label}.\n`);
  else if (dryRun)
    writeLaunchdJobPreview("paper refresh", plan, { calendar: plan.schedule });
  else {
    await installLaunchdJob(plan);
    process.stdout.write(`Installed ${plan.label} at ${plan.plistPath}.\n`);
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : usage}\n`);
  process.exitCode = 1;
}
