import { parseConfig } from "../config/index.js";
import { monday } from "../curation/reader.js";
import { activity as fileActivity } from "./activity.js";
import { campus, inventory, roster } from "./campus.js";
import { historyStatus } from "./history.js";
import { morning, morningJob } from "./morning.js";
import {
  level,
  type Observation,
  optional,
  readLocal,
  unknown,
} from "./observation.js";
import { installedJobs, schedule } from "./schedule.js";
import { lectures, papers, refreshServices } from "./services.js";
import { usage } from "./usage.js";

export async function configuration(path: string) {
  const value = parseConfig(Buffer.from(await readLocal(path)));
  if (!("activeSemester" in value))
    throw new Error("An academic configuration is required.");
  return value;
}
export type Dashboard = Awaited<ReturnType<typeof snapshot>>;
export async function snapshot(path: string, now = new Date()) {
  const config = await configuration(path);
  const options = config.ntulearn;
  const active = roster(config);
  const root = config.stateRoot;
  const [courses, refresh, archive, registration, totals, jobs, files] =
    await Promise.all([
      optional(() => inventory(config, active)),
      refreshServices(root, now),
      config.papers ? papers(root, active, now) : null,
      optional(() => lectures(config, active, now)),
      usage(config, now),
      installedJobs(path),
      optional(() => fileActivity(config, now)),
    ]);
  const [job, daily, weekly] = await Promise.all([
    optional(() => morningJob(root, path, now)),
    optional(() => campus("daily", options?.schedulePath, courses, now)),
    optional(() => campus("weekly", options?.weeklySchedulePath, courses, now)),
  ]);
  const filed = await optional(() => morning(root, active, now, daily, weekly));
  const routes = active.sites.map((s) => {
    const material =
      daily?.sites.get(s.siteId) ??
      unknown("Check the daily receipt and course roster in NTULearn.");
    const videos =
      weekly?.sites.get(s.siteId) ??
      unknown("Check the weekly receipt and course roster in NTULearn.");
    const filing =
      filed?.sites.get(s.siteId) ??
      unknown("Check the morning receipt in Academic OS.");
    const states = [material, videos, filing].map((r) => level[r.state]);
    return {
      name: s.name,
      role: s.role,
      material,
      filing,
      videos,
      group: states.includes("action")
        ? "action"
        : states.includes("waiting")
          ? "waiting"
          : "good",
    };
  });
  const services: { name: string; status: Observation }[] = [];
  function add(name: string, status: Observation) {
    services.push({ name, status });
  }
  if (
    !active.approved ||
    active.targets.some((t) => !active.sites.some((s) => s.target === t))
  )
    add("Roster", unknown("Check active targets and scheduled course IDs."));
  add(
    "06:00 job",
    job ?? unknown("Check the morning launcher receipt on the Mini."),
  );
  add(
    "Morning filing",
    filed?.service ?? unknown("Check the 06:00 receipt and active targets."),
  );
  add("Calendar", refresh.calendar);
  add("Tasks", refresh.tasks);
  if (options?.lectureSourcesPath) {
    add("Source registration", refresh.registration);
    add(
      "Lecture checks",
      registration ??
        unknown("Check the source list and NTULearn notes receipt."),
    );
  }
  if (archive) {
    add("PYP mirror", archive.refresh);
    add("Finals filing", archive.filing);
  }
  const history = await historyStatus(
    root,
    now,
    !!jobs["academic-os.evaluation-history"],
  );
  if (history) add("Chat history", history);
  const frequent = jobs["academic-os.materials-refresh"];
  if (frequent && /last exit code = [1-9]/u.test(frequent))
    add(
      "Material checks",
      unknown("Check the last scheduled pull and launcher approval."),
    );
  const timings = schedule(config, path, now, jobs, routes, services);
  for (const label of totals.incomplete)
    add(`${label} usage`, unknown("Check saved usage records."));
  return {
    schemaVersion: 1,
    asOf: now.toISOString(),
    semester: config.activeSemester,
    targetCount: active.targets.length,
    dailyAt: daily?.at ?? null,
    weeklyAt: weekly?.at ?? null,
    filingAt: filed?.service.observedAt ?? null,
    files,
    routes,
    services,
    morning: filed?.totals ?? null,
    nextMirror: archive?.next ?? null,
    week: monday(now),
    schedule: timings,
    ...totals,
  };
}
