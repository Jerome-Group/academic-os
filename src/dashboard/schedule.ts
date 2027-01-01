import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { AcademicConfig } from "../config/index.js";
import { nextRefresh } from "../papers/run.js";
import { materialWindow } from "../routine/material-window.js";
import { hour, level, type Observation, type State } from "./observation.js";

export function nextSlot(now: Date, localHour: number, saturday = false) {
  const sg = new Date(now.getTime() + 8 * hour);
  const next = new Date(
    Date.UTC(sg.getUTCFullYear(), sg.getUTCMonth(), sg.getUTCDate(), localHour),
  );
  if (saturday) next.setUTCDate(next.getUTCDate() + 6 - next.getUTCDay());
  if (next <= sg) next.setUTCDate(next.getUTCDate() + (saturday ? 7 : 1));
  return new Date(next.getTime() - 8 * hour).toISOString();
}
const jobs = [
  "academic-os.morning-routine",
  "academic-os.state-refresh",
  "academic-os.papers",
  "academic-os.materials-refresh",
  "academic-os.evaluation-history",
  "ntulearn.watchdog",
  "ntulearn.weekly",
] as const;
type Job = (typeof jobs)[number];
type Loaded = Partial<Record<Job, string>>;
async function readJob(job: Job) {
  if (
    process.platform !== "darwin" ||
    !process.getuid ||
    new Intl.DateTimeFormat().resolvedOptions().timeZone !== "Asia/Singapore"
  )
    return "";
  try {
    const { stdout } = await promisify(execFile)(
      "/bin/launchctl",
      ["print", `gui/${process.getuid()}/com.jerome-group.${job}`],
      { timeout: 1500, maxBuffer: 128 * 1024 },
    );
    return stdout;
  } catch {
    return "";
  }
}
export async function installedJobs(path: string): Promise<Loaded> {
  const morning = await readJob("academic-os.morning-routine");
  if (!morning.split("\n").some((l) => l.trim() === path)) return {};
  const entries = await Promise.all(
    jobs.map(
      async (job) =>
        [
          job,
          job === "academic-os.morning-routine" ? morning : await readJob(job),
        ] as const,
    ),
  );
  return Object.fromEntries(entries);
}
function combined(list: Observation[]): State {
  const active = list.filter((s) => s.state !== "disabled");
  return (
    active.find((r) => r.level === "action")?.state ??
    active.find((r) => r.level === "waiting")?.state ??
    (active.length ? "current" : "disabled")
  );
}
export function schedule(
  config: AcademicConfig,
  path: string,
  now: Date,
  jobs: Loaded,
  sites: { material: Observation; videos: Observation }[],
  services: { name: string; status: Observation }[],
) {
  const morning = jobs["academic-os.morning-routine"] ?? "";
  const refresh = jobs["academic-os.state-refresh"] ?? "";
  const papers = jobs["academic-os.papers"] ?? "";
  const daily = jobs["ntulearn.watchdog"] ?? "";
  const weekly = jobs["ntulearn.weekly"] ?? "";
  const match = (value: string, expected: Record<string, number[]>) => {
    const actual: Record<string, number[]> = {};
    for (const [, field, n] of value.matchAll(
      /"(Minute|Hour|Day|Weekday|Month)" => (\d+)\b/gu,
    )) {
      if (field && n) {
        actual[field] ??= [];
        actual[field].push(Number(n));
      }
    }
    return (
      Object.keys(actual).length === Object.keys(expected).length &&
      Object.entries(expected).every(
        ([k, n]) => actual[k]?.sort((a, b) => a - b).join() === n.join(),
      )
    );
  };
  const has = (job: string, arg: string) =>
    job.split("\n").some((l) => l.trim() === arg);
  const every = (job: string, seconds: number) =>
    has(job, `run interval = ${seconds} seconds`);
  const get = (names: string[]) =>
    services.filter((s) => names.includes(s.name)).map((s) => s.status);
  const rows: {
    title: string;
    cadence: string;
    detail: string;
    confirmed: boolean;
    last: string | null;
    state: State;
    level: Observation["level"];
    next: string | null;
    approximate: boolean;
  }[] = [];
  const add = (
    title: string,
    cadence: string,
    observations: Observation[],
    confirmed: boolean,
    next: string | null,
    detail: string,
    approximate = false,
  ) => {
    const last =
      observations
        .flatMap((o) => (o.observedAt ? [o.observedAt] : []))
        .sort()
        .at(-1) ?? null;
    const state = combined(observations);
    rows.push({
      title,
      cadence,
      detail,
      confirmed,
      last,
      state,
      level: level[state],
      next: confirmed ? next : null,
      approximate,
    });
  };
  const history = jobs["academic-os.evaluation-history"] ?? "";
  if (history || get(["Chat history"]).length) {
    const next = new Date(nextSlot(now, 9));
    next.setUTCDate(next.getUTCDate() + ((4 - next.getUTCDay() + 7) % 7));
    add(
      "Chat history",
      "Thursday · 09:00",
      get(["Chat history"]),
      has(history, join(config.stateRoot, "history-sync-status.json")) &&
        match(history, { Weekday: [4], Hour: [9], Minute: [0] }),
      next.toISOString(),
      "Codex · T3 Code",
    );
  }
  const options = config.ntulearn;
  const frequent = jobs["academic-os.materials-refresh"] ?? "";
  if (options?.schedulePath) {
    const observations = sites.map((s) => s.material);
    const at = observations
      .flatMap((s) => (s.observedAt ? [s.observedAt] : []))
      .sort()
      .at(-1);
    const next = at ? new Date(Date.parse(at) + hour / 2) : null;
    add(
      "Material checks",
      "Every 30 min · 06:05–00:00",
      [...observations, ...get(["Material checks"])],
      has(frequent, path) && every(frequent, 1800),
      next && next > now && materialWindow(next) ? next.toISOString() : null,
      "NTULearn · New editions trigger filing · 1 h cooldown",
      true,
    );
  }
  if (options?.schedulePath)
    add(
      "Daily materials",
      "Daily · 05:00",
      sites.map((s) => s.material),
      has(daily, "watchdog-due") &&
        every(daily, 1200) &&
        match(daily, { Hour: [5], Minute: [0] }),
      nextSlot(now, 5),
      "NTULearn · Catch-up every 20 min",
    );
  add(
    "Morning filing",
    "Daily · 06:00",
    get(["06:00 job", "Morning filing"]),
    has(morning, path) && match(morning, { Hour: [6], Minute: [0] }),
    nextSlot(now, 6),
    "Academic OS · Files & Profiles",
  );
  if (options?.weeklySchedulePath)
    add(
      "Teaching videos",
      "Saturday · 20:00",
      sites.map((s) => s.videos),
      has(weekly, "weekly-due") &&
        every(weekly, 2700) &&
        match(weekly, { Hour: [20], Minute: [0], Weekday: [6] }),
      nextSlot(now, 20, true),
      "NTULearn · Catch-up every 45 min",
    );
  const maintenance = get(["Calendar", "Tasks", "Source registration"]);
  const latest = maintenance
    .flatMap((s) => (s.observedAt ? [s.observedAt] : []))
    .sort()
    .at(-1);
  const estimate =
    latest && !has(refresh, "runs = 0") ? Date.parse(latest) + hour / 6 : 0;
  add(
    "State refresh",
    "Every 10 min",
    maintenance,
    has(refresh, path) && every(refresh, 600),
    estimate > now.getTime() ? new Date(estimate).toISOString() : null,
    options?.lectureSourcesPath
      ? "Calendar · Tasks · Source registration"
      : "Calendar · Tasks",
    true,
  );
  if (options?.lectureSourcesPath)
    add(
      "Lecture checks",
      "On registration",
      get(["Lecture checks"]),
      has(weekly, "weekly-due") &&
        weekly.includes(`"${dirname(options.lectureSourcesPath)}"`),
      null,
      "NTULearn · New notes or recordings",
    );
  if (config.papers)
    add(
      "PYP mirror",
      "Quarterly · 10:15",
      get(["PYP mirror", "Finals filing"]),
      has(papers, path) &&
        match(papers, {
          Month: [3, 6, 9, 12],
          Day: [1, 1, 1, 1],
          Hour: [10, 10, 10, 10],
          Minute: [15, 15, 15, 15],
        }),
      nextRefresh(now),
      "1 Mar, Jun, Sep, Dec · Includes finals",
    );
  return rows;
}
