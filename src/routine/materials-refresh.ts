import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { installedJobs } from "../dashboard/schedule.js";
import { authorized } from "../dashboard/selection.js";

import { configuration } from "../dashboard/snapshot.js";
import { filingDue } from "./material-trigger.js";
import { materialWindow } from "./material-window.js";

async function execute(file: string, args: string[]) {
  return new Promise<number>((resolve, reject) => {
    const task = spawn(file, args, { stdio: "ignore" });
    task.once("error", reject);
    task.once("close", (code) => resolve(code ?? 1));
  });
}
export async function refreshMaterials(
  path: string,
  now: Date,
  run = execute,
  approve: (
    path: string,
  ) => Promise<{ approval: string; launcher: string }> = authorized,
  jobs = installedJobs,
  due = async () => filingDue(await configuration(path), new Date()),
) {
  if (!materialWindow(now)) return 0;
  const loaded = await jobs(path);
  if (!loaded["academic-os.morning-routine"] || !loaded["ntulearn.watchdog"])
    return 1;
  if (
    [
      loaded["academic-os.morning-routine"],
      loaded["ntulearn.watchdog"],
      loaded["ntulearn.weekly"],
    ].some((j) => /^\s*state = running\s*$/mu.test(j ?? ""))
  )
    return 75;
  const plan = await approve(path);
  const result = await run(plan.launcher, ["watchdog"]);
  if (result !== 0 && result !== 1) return result;
  if ((await approve(path)).approval !== plan.approval) return 1;
  if (!(await due())) return result;
  const filing = await run("/bin/launchctl", [
    "kickstart",
    `gui/${process.getuid?.()}/com.jerome-group.academic-os.morning-routine`,
  ]);
  return filing || result;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2];
  process.exitCode = path
    ? await refreshMaterials(path, new Date()).catch(() => 1)
    : 64;
}
