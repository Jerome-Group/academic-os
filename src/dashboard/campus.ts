import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import {
  type AcademicConfig,
  resolveConfiguredResearchProjects,
} from "../config/index.js";
import {
  access,
  matches,
  weeklyRecord,
  weeklyStatus,
} from "../imports/attempts.js";
import {
  decode,
  digest,
  envelope,
  sameCourses,
  scheduleRecord,
  scheduleStatus,
} from "../imports/records.js";
import { uniqueCourses } from "../imports/targets.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import {
  count,
  exact,
  observation,
  optional,
  readLocal,
  receipt,
  showWhen,
  stamp,
  unknown,
} from "./observation.js";

export type Binding = {
  target: string;
  name: string;
  role: string;
  siteId: string;
  destination: string;
};
export function roster(config: AcademicConfig) {
  const term = config.activeSemester;
  const modules = (config.semesters[term]?.modules ?? []).map(
    (code) => `${term}/${code}`,
  );
  const research = resolveConfiguredResearchProjects(config).filter(
    (p) => p.status === "active",
  );
  const targets = [...modules, ...research.map((p) => `Research/${p.folder}`)];
  const options = config.ntulearn;
  const sites: Binding[] = [];
  const ids = options?.scheduledCourseIds ?? [];
  for (const id of new Set(ids)) {
    const route = options?.bindings[id];
    if (!route || !targets.includes(route.module)) continue;
    const project = research.find(
      (p) => `Research/${p.folder}` === route.module,
    );
    sites.push({
      siteId: sha256(id),
      target: route.module,
      name: route.module.split("/").at(-1) ?? "",
      role:
        route.role === "lec"
          ? "Lecture"
          : ["tut", "tutorial"].includes(route.role)
            ? "Tutorial"
            : project
              ? "Research"
              : "Course",
      destination: project ? `Research/${project.key}` : route.module,
    });
  }
  return {
    sites,
    targets,
    modules,
    approved: ids.length > 0 && sites.length === ids.length,
  };
}
export type Roster = ReturnType<typeof roster>;
export async function inventory(config: AcademicConfig, active: Roster) {
  const opts = config.ntulearn;
  if (!active.approved || !opts) return null;
  const text = await readLocal(opts.coursesPath);
  const all = uniqueCourses(text, opts.libraryRoot);
  const enabled = all.filter((c) => c.enabled);
  if (
    !exact(
      active.sites.map((s) => s.siteId),
      enabled.map((c) => c.siteId),
    ) ||
    enabled.some(
      (c) =>
        !isContainedBy(opts.libraryRoot, c.destination) ||
        opts.libraryRoot === c.destination ||
        c.module !== active.sites.find((s) => s.siteId === c.siteId)?.target,
    )
  )
    return null;
  return {
    all,
    enabled,
    confirm: async () => (await readLocal(opts.coursesPath)) === text,
  };
}

const summary = z.strictObject({
  ...envelope,
  schemaVersion: z.literal(1),
  kind: z.enum(["daily", "weekly"]),
  finishedAt: stamp,
  status: z.string(),
  sites: z
    .array(
      z.strictObject({
        siteId: digest,
        destinationSha256: digest,
        status: z.string(),
        access: access.nullable(),
        lastSuccessfulAt: stamp.nullable(),
        ready: count.nullable(),
        unresolved: count.nullable(),
      }),
    )
    .max(1000),
});
type Entry = z.infer<typeof summary>["sites"][number];
type Kind = "daily" | "weekly";
function describe(kind: Kind, s: Entry, when: string, schedule: string) {
  const at = when,
    last = s.lastSuccessfulAt;
  const say = (state: Parameters<typeof observation>[0], detail: string) =>
    observation(state, at, last, detail);
  const source = kind === "daily" ? "daily pull" : "weekly video job";
  if (s.status === "disabled")
    return say("disabled", "Videos off for this site.");
  if (schedule === "missed" || schedule === "interrupted")
    return say("overdue", `Check the NTULearn ${source} on the Mini.`);
  if (schedule === "pending" || schedule === "skipped")
    return say("pending", `Waiting for the scheduled ${source}.`);
  switch (s.access) {
    case "login":
      return say("login", "Run npm run login in NTULearn on the Mini.");
    case "locked":
      return say("locked", "Course locked. The next scheduled check retries.");
    case "refused":
      return say("refused", "Confirm course access on NTULearn.");
    case "empty":
      return say(
        "empty",
        kind === "daily"
          ? "Outline empty. Checks continue daily."
          : "No videos listed.",
      );
  }
  if (s.status === "pending")
    return say("pending", "Awaiting the next NTULearn run.");
  if (s.status === "failed")
    return say("failed", `Inspect the NTULearn ${source}.`);
  if (s.status === "partial" || s.unresolved)
    return say(
      "review",
      `${s.unresolved ? `${s.unresolved} unresolved. ` : ""}Review the NTULearn ${source}.`,
    );
  return say(
    "complete",
    kind === "daily"
      ? "Materials checked."
      : s.ready === null
        ? "Video check complete."
        : `${s.ready} ready · ${s.unresolved ?? "—"} unresolved`,
  );
}
export type Campus = NonNullable<Awaited<ReturnType<typeof campus>>>;
export async function campus(
  kind: Kind,
  path: string | undefined,
  courses: Awaited<ReturnType<typeof inventory>>,
  now: Date,
) {
  if (!courses || !path) return null;
  const weekly = kind === "weekly";
  const text = await readLocal(path);
  const run = weekly
    ? decode(text, weeklyRecord, "weekly")
    : decode(text, scheduleRecord, "daily");
  const schedule =
    "kind" in run ? weeklyStatus(run, now) : scheduleStatus(run, now);
  if (
    !sameCourses(run, courses.all) ||
    run.sites.length !== courses.all.length ||
    schedule === "future"
  )
    return null;
  if (!run.finishedAt || !run.attemptId || !run.startedAt) {
    const state =
      schedule === "interrupted" || schedule === "missed"
        ? "overdue"
        : "pending";
    return {
      id: null,
      at: run.startedAt,
      sites: new Map(
        courses.enabled.map((c) => [
          c.siteId,
          observation(
            state,
            run.startedAt,
            null,
            state === "pending"
              ? "Awaiting a completed check."
              : "Check the NTULearn job on the Mini.",
          ),
        ]),
      ),
    };
  }
  const report = await receipt(
    join(dirname(path), weekly ? "status.json" : "daily-status.json"),
    summary,
  );
  if (
    report.attemptId !== run.attemptId ||
    report.kind !== kind ||
    report.startedAt !== run.startedAt ||
    report.finishedAt !== run.finishedAt ||
    report.status !== run.status ||
    !exact(
      courses.enabled.map((c) => c.siteId),
      report.sites.map((s) => s.siteId),
    )
  )
    return null;
  const sites = new Map<string, ReturnType<typeof observation>>();
  for (const course of courses.enabled) {
    const row = run.sites.find((s) => s.siteId === course.siteId);
    const detail = report.sites.find((s) => s.siteId === course.siteId);
    const result = await optional(async () => {
      if (
        !row ||
        !detail ||
        row.destinationSha256 !== detail.destinationSha256 ||
        row.status !== detail.status ||
        (row.status === "disabled") !==
          (weekly && course.visualLessons === false) ||
        ("access" in row && row.access !== detail.access) ||
        !matches(row.status, detail.access) ||
        (row.status === "complete"
          ? detail.lastSuccessfulAt !== report.finishedAt
          : !!detail.lastSuccessfulAt &&
            detail.lastSuccessfulAt > report.startedAt) ||
        (!weekly && (detail.ready !== null || detail.unresolved !== null))
      )
        return null;
      showWhen(now, report.finishedAt, detail.lastSuccessfulAt);
      return describe(kind, detail, report.finishedAt, schedule);
    });
    sites.set(
      course.siteId,
      result ?? unknown("Check this site's NTULearn receipt."),
    );
  }
  if ((await readLocal(path)) !== text || !(await courses.confirm()))
    return null;
  return { id: report.attemptId, at: report.finishedAt, sites };
}
