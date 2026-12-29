import { lstat, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { decode } from "../imports/records.js";
import { type Binding, inventory, roster } from "./campus.js";
import { hour, readLocal } from "./observation.js";
import { installedJobs } from "./schedule.js";
import { configuration } from "./snapshot.js";

const owner = z.object({
  statePath: z.string(),
  academicOS: z.object({ config: z.string(), launcher: z.string() }),
});
export function approvalPath(path: string) {
  return join(dirname(path), "dashboard-runs.json");
}
async function owned(path: string, executable = false) {
  const info = await lstat(path);
  if (
    info.uid !== process.getuid?.() ||
    info.mode & (executable ? 0o022 : 0o077) ||
    (executable && !(info.mode & 0o100))
  )
    throw new Error("Check local file ownership.");
  return readLocal(path);
}

export async function candidates(path: string) {
  const source = await readLocal(path);
  const config = await configuration(path);
  const active = roster(config);
  const n = config.ntulearn;
  const launcher = join(homedir(), ".local", "bin", "ntulearn");
  const filing = join(homedir(), ".local", "bin", "academic-os");
  if (
    !n?.schedulePath ||
    !active.approved ||
    new Set(active.targets).size !== active.targets.length ||
    active.targets.some((t) => !active.sites.some((s) => s.target === t))
  )
    throw new Error("Check active routes.");
  const directory = dirname(n.schedulePath);
  const raw = await readLocal(n.coursesPath);
  const peer = decode(raw, owner, "campus settings");
  const list = await inventory(config, active);
  if (
    !list ||
    dirname(peer.statePath) !== directory ||
    (await realpath(peer.academicOS.config)) !== path ||
    peer.academicOS.launcher !== filing ||
    list.enabled.some(
      (c) =>
        !c.key.trim() ||
        c.key.trim().toLowerCase() === "all" ||
        c.key.startsWith("-"),
    ) ||
    (await readLocal(n.coursesPath)) !== raw ||
    (await readLocal(path)) !== source
  )
    throw new Error("Check the manual filing route.");
  const approval = `${JSON.stringify({
    schemaVersion: 1,
    config: sha256(source),
    courses: sha256(raw),
    pull: sha256(await owned(launcher, true)),
    file: sha256(await owned(filing, true)),
  })}\n`;
  const sites = active.sites.map((s) => {
    const course = list.enabled.find((c) => c.siteId === s.siteId);
    if (!course) throw new Error("Check course roster.");
    return { ...s, key: course.key };
  });
  return {
    approval,
    config,
    sites,
    targets: active.targets,
    launcher,
    directory,
    courses: sha256(raw),
  };
}

export type Selection = Awaited<ReturnType<typeof candidates>>;
export type Site = Binding & { key: string };
export async function authorized(path: string) {
  const approval = await owned(approvalPath(path));
  const plan = await candidates(path);
  if (plan.approval !== approval)
    throw new Error("Recheck the installed pair.");
  return plan;
}
export function handoff(now: Date) {
  const sg = new Date(now.getTime() + 8 * hour);
  const minute = sg.getUTCHours() * 60 + sg.getUTCMinutes();
  return minute >= 290 && minute < 365;
}
export async function blocked(path: string, now: Date) {
  const jobs = await installedJobs(path);
  if (
    handoff(now) &&
    jobs["ntulearn.watchdog"] &&
    jobs["academic-os.morning-routine"]
  )
    return "Daily handoff · 04:50–06:05 SGT";
  return [
    jobs["ntulearn.watchdog"],
    jobs["ntulearn.weekly"],
    jobs["academic-os.morning-routine"],
  ].some((job) => /^\s*state = running\s*$/mu.test(job ?? ""))
    ? "Scheduled run active"
    : null;
}
