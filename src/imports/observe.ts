import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import {
  independentFile,
  readNoFollow,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { dailyAccess, weeklyAttempt } from "./attempts.js";
import {
  decode,
  type Edition,
  editionKey,
  manifestRecord,
  receiptRecord,
  type Schedule,
  sameCourses,
  scheduleRecord,
  scheduleStatus,
} from "./records.js";
import { importPlan, type Route, reason, type SiteReport } from "./targets.js";

export type VerifiedSite = {
  route: Route;
  entries: Edition[];
  attemptId: string;
};
type Work = { hashed: number; reused: number };
export type ImportReport = Work & {
  schemaVersion: 2;
  outcome: "ready" | "current" | "verified" | "attention" | "unobserved";
  schedule: string | null;
  latestAttempt?: Schedule["status"];
  attemptId?: string | null;
  weekly?: { attemptId: string | null; schedule: string };
  sites: SiteReport[];
  gaps: string[];
};

function requireEvidence(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) throw new Error(message);
}

export async function verifyBytes(
  root: string,
  entry: Pick<Edition, "relativePath" | "sha256"> & { bytes: number | null },
  purpose: "mirror" | "academic-copy" = "mirror",
) {
  const path = await resolveSafeFile(
    root,
    entry.relativePath.split("/"),
    "Manifest file",
  );
  if (purpose === "academic-copy") await independentFile(path);
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (purpose === "academic-copy")
      requireEvidence(
        info.nlink === 1,
        "The academic copy shares an inode with another file. Keep an independent copy.",
      );
    requireEvidence(
      info.isFile() &&
        (info.size === entry.bytes ||
          (purpose === "academic-copy" && entry.bytes === null)),
      "Source bytes differ from the manifest.",
    );
    const hash = createHash("sha256");
    for await (const block of file.createReadStream({ autoClose: false }))
      hash.update(block);
    requireEvidence(
      hash.digest("hex") === entry.sha256,
      "Source digest differs from the manifest.",
    );
  } finally {
    await file.close();
  }
}

async function inspectSite(
  route: Route,
  run: Schedule | undefined,
  due: string | null,
  now: Date,
  work: Work,
  access: SiteReport["access"],
  index?: MorningIndex,
): Promise<
  Omit<SiteReport, "target" | "destination"> & {
    verified?: VerifiedSite | undefined;
    weeklyGuard?: (() => Promise<void>) | undefined;
  }
> {
  const { course } = route;
  const row = run?.sites.find((s) => s.siteId === course.siteId);
  // The producer has not committed a receipt for a pending site. Its mirror
  // can legitimately be absent or belong to the previous attempt.
  if (row?.status === "pending")
    return {
      status:
        due === "running" || due === "failed" ? "pending" : (due ?? "pending"),
    };
  const root = course.destination;
  const control = async (name: string, limit: number) =>
    readNoFollow(await resolveSafeFile(root, [name], name), limit);
  const readReceipt = () => control("Sync status.json", 16384);
  try {
    await lstat(join(root, "Sync status.json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { status: "missing" };
    throw error;
  }
  const opening = await readReceipt();
  const r = decode(opening, receiptRecord, "site receipt");
  if (r.schemaVersion === 1)
    return {
      status: "legacy",
      error: "Use the saved-evidence migration or a verified manual import.",
    };
  requireEvidence(
    r.siteId === course.siteId &&
      r.startedAt <= now.toISOString() &&
      (!r.finishedAt || r.finishedAt <= now.toISOString()),
    "Receipt and configured site or clock disagree.",
  );
  if (run)
    requireEvidence(
      row &&
        row.destinationSha256 === course.destinationSha256 &&
        r.siteId === row.siteId &&
        r.attemptId === run.attemptId &&
        r.status === row.status &&
        run.startedAt &&
        r.startedAt >= run.startedAt &&
        r.startedAt <= now.toISOString() &&
        (!r.finishedAt ||
          r.finishedAt <= (run.finishedAt ?? now.toISOString())),
      "Receipt and scheduled attempt disagree.",
    );
  if (r.status === "complete") {
    const empty =
      r.counts.downloaded + r.counts.skipped + r.counts.markdown === 0;
    requireEvidence(empty === (access === "empty"), "Invalid site receipt.");
  }
  const info = {
    finishedAt: r.finishedAt,
    lastSuccessfulAt: r.lastSuccessfulAt,
    unread: r.unread,
    ...(r.status === "partial"
      ? {
          error: `${r.counts.uncopied} unavailable, ${r.counts.failures} failed, ${r.unread.length} unread. ${r.verification === "passed" && !run ? "Verified subset only." : "No academic filing."}`,
        }
      : {}),
  };
  if (!r.manifestSha256) {
    requireEvidence(
      (await readReceipt()) === opening,
      "Receipt changed during inspection.",
    );
    return { ...info, status: r.status };
  }
  const manifest = () => control("Source manifest.json", 32 * 1024 * 1024);
  const source = await manifest();
  requireEvidence(
    sha256(source) === r.manifestSha256,
    "Manifest digest differs from the receipt.",
  );
  const m = decode(source, manifestRecord, "source manifest");
  const files = m.entries.filter((e) => e.kind === "attachment").length;
  requireEvidence(
    m.siteId === course.siteId &&
      m.attemptId === r.attemptId &&
      files === r.counts.downloaded + r.counts.skipped &&
      files + r.counts.markdown === m.entries.length,
    "Manifest ownership or counts disagree.",
  );
  const courseFile = () => control("Course.md", 8 * 1024 * 1024);
  const header = await courseFile();
  const bindings = [
    ...header.matchAll(
      /^- Source: https:\/\/ntulearn\.ntu\.edu\.sg\/ultra\/courses\/([^/\s]+)\/outline$/gmu,
    ),
  ];
  requireEvidence(
    bindings.length === 1 && bindings[0]?.[1] === course.courseId,
    "Course.md and the configured course ID disagree.",
  );
  for (const entry of m.entries) {
    const digest = editionKey(course.siteId, entry);
    const stamp = async () =>
      JSON.stringify([
        root,
        entry.relativePath,
        entry.bytes,
        entry.kind,
        digest,
        await fileStamp(root, entry.relativePath),
      ]);
    const read = async () => {
      work.hashed++;
      await verifyBytes(root, entry);
      return { digest, value: null };
    };
    if (index) {
      const hashed = work.hashed;
      await index.observe(
        `edition/1/${course.siteId}/${entry.sourceIdentity}`,
        stamp,
        read,
      );
      if (work.hashed === hashed) work.reused++;
    } else {
      const before = await stamp();
      await read();
      requireEvidence(
        (await stamp()) === before,
        "Source changed during inspection.",
      );
    }
  }
  requireEvidence(
    (await courseFile()) === header &&
      (await manifest()) === source &&
      (await readReceipt()) === opening,
    "Site evidence changed during inspection.",
  );
  const confirm = async () => {
    await route.confirm();
    requireEvidence(
      (await readReceipt()) === opening &&
        (await manifest()) === source &&
        (await courseFile()) === header,
      "Producer publication changed during filing.",
    );
  };
  const timely =
    due === "complete" ||
    due === "catch-up" ||
    due === "partial" ||
    due === "failed";
  const status =
    r.status !== "complete"
      ? r.status
      : !run
        ? "verified"
        : timely
          ? "current"
          : (due ?? "unknown");
  return {
    ...info,
    status,
    entries: m.entries.length,
    weeklyGuard:
      timely && r.status === "partial" && r.verification === "passed"
        ? confirm
        : undefined,
    verified:
      status === "current" ||
      status === "verified" ||
      (!run && r.status === "partial" && r.verification === "passed")
        ? {
            route: { ...route, confirm },
            entries: m.entries,
            attemptId: m.attemptId,
          }
        : undefined,
  };
}

export async function observeImports(
  config: AcademicConfig,
  now: Date,
  options: {
    preflight?: boolean;
    index?: MorningIndex;
    compare?: boolean;
    manual?: boolean;
    site?: string | undefined;
    targets?: ReadonlySet<string>;
  } = {},
) {
  const report: ImportReport = {
    schemaVersion: 2,
    outcome: "unobserved",
    schedule: null,
    sites: [],
    gaps: [],
    hashed: 0,
    reused: 0,
  };
  const verified: VerifiedSite[] = [];
  const routes: Route[] = [];
  try {
    const scheduled = !options.manual && !!config.ntulearn?.schedulePath;
    const weeklyPath =
      scheduled && !options.preflight
        ? config.ntulearn?.weeklySchedulePath
        : undefined;
    if (
      !options.manual &&
      !scheduled &&
      (config.ntulearn?.weeklySchedulePath ||
        config.ntulearn?.scheduledCourseIds)
    )
      throw new Error(
        "Configure daily filing before enrolling scheduled sites or weekly lessons.",
      );
    const plan = await importPlan(config, scheduled, options.site);
    const includes = (target: string) => options.targets?.has(target) ?? true;
    const plannedRoutes = plan.routes.filter(({ target }) => includes(target));
    if (!scheduled) routes.push(...plannedRoutes);
    const readRun = () => readNoFollow(plan.schedulePath ?? "", 1024 * 1024);
    const source =
      options.preflight || !scheduled ? undefined : await readRun();
    const run =
      source === undefined
        ? undefined
        : decode(source, scheduleRecord, "NTULearn schedule");
    if (run) {
      report.latestAttempt = run.status;
      report.attemptId = run.attemptId;
    }
    const due = run ? scheduleStatus(run, now) : null;
    const mismatch = run && !sameCourses(run, plan.courses);
    report.schedule = mismatch ? "configuration-changed" : due;
    const invalid = mismatch || due === "future";
    const daily =
      run &&
      !invalid &&
      plan.schedulePath &&
      (weeklyPath || config.ntulearn?.scheduledCourseIds)
        ? await dailyAccess(plan.schedulePath, run, plan.courses)
        : undefined;
    let weekly: Awaited<ReturnType<typeof weeklyAttempt>> | undefined;
    if (weeklyPath) {
      try {
        weekly = await weeklyAttempt(weeklyPath, plan.courses, now);
        if (weekly.attemptId === run?.attemptId) {
          weekly = undefined;
          throw new Error("Daily and weekly attempts must be independent.");
        }
        report.weekly = {
          attemptId: weekly.attemptId,
          schedule: weekly.schedule,
        };
        if (weekly.schedule !== "complete")
          report.gaps.push(`NTULearn weekly · ${weekly.schedule}`);
      } catch (error) {
        report.weekly = { attemptId: null, schedule: "unknown" };
        report.gaps.push(`NTULearn weekly · ${reason(error)}`);
      }
    }
    const confirmSchedule = async (when: string) => {
      await daily?.confirm();
      if (source !== undefined)
        requireEvidence(
          (await readRun()) === source,
          `Schedule changed during ${when}.`,
        );
    };
    for (const route of plannedRoutes) {
      const { course, destination, target } = route;
      const site: Pick<
        SiteReport,
        "target" | "destination" | "key" | "siteId" | "weekly" | "access"
      > = {
        target,
        destination,
        key: course.key,
        siteId: course.siteId,
      };
      try {
        if (options.preflight) {
          report.sites.push({ ...site, status: "bound" });
          continue;
        }
        requireEvidence(!invalid, `Invalid schedule · ${report.schedule}.`);
        if (daily) site.access = daily.site(course);
        if (weeklyPath) {
          route.weekly = null;
          if (weekly) {
            try {
              const { evidence, ...outcome } = await weekly.site(course);
              route.weekly = evidence ?? null;
              site.weekly = outcome;
              if (!["complete", "disabled"].includes(outcome.status))
                report.gaps.push(
                  course.key +
                    " weekly · " +
                    (outcome.access && outcome.access !== "open"
                      ? outcome.access
                      : outcome.status),
                );
            } catch (error) {
              site.weekly = {
                status: "invalid",
                access: null,
                error: reason(error),
              };
              report.gaps.push(`${course.key} weekly · ${reason(error)}`);
            }
          }
        }
        if (
          (site.access === "login" || site.access === "error") &&
          run?.sites.some(
            (row) => row.siteId === course.siteId && row.status === "failed",
          ) &&
          due === "failed"
        ) {
          report.sites.push({ ...site, status: "failed" });
          continue;
        }
        const {
          verified: observation,
          weeklyGuard,
          ...result
        } = await inspectSite(
          route,
          run,
          due,
          now,
          report,
          site.access,
          options.index,
        );
        if (site.access === "empty")
          requireEvidence(
            result.entries === 0,
            "Empty outline and receipt disagree.",
          );
        if (site.access === "login" && observation)
          throw new Error("Expired login cannot admit a completed site.");
        report.sites.push({ ...site, ...result });
        if (observation) {
          if (scheduled) {
            const bound = observation.route;
            observation.route = {
              ...bound,
              confirm: async () => {
                await bound.confirm();
                await confirmSchedule("filing");
              },
            };
            routes.push(observation.route);
          }
          verified.push(observation);
        } else if (
          route.weekly &&
          weeklyGuard &&
          (site.access === "empty" || site.access === "open")
        ) {
          routes.push({
            ...route,
            confirm: async () => {
              await weeklyGuard();
              await confirmSchedule("weekly filing");
            },
          });
        }
      } catch (error) {
        report.sites.push({ ...site, status: "invalid", error: reason(error) });
      }
    }
    for (const site of plan.sites) {
      if (!includes(site.target)) continue;
      report.sites.push(
        invalid && site.status === "excluded"
          ? {
              ...site,
              status: "invalid",
              error: `Invalid schedule · ${report.schedule}.`,
            }
          : site,
      );
    }
    await plan.confirm();
    await confirmSchedule("inspection");
    const unknown = report.sites.some((s) =>
      ["missing", "legacy", "invalid", "unconfigured"].includes(s.status),
    );

    if (
      report.schedule &&
      report.schedule !== "complete" &&
      report.schedule !== "catch-up"
    )
      report.gaps.push(`NTULearn schedule · ${report.schedule}`);
    const groups = new Map<string, string[]>();
    for (const site of report.sites)
      if (
        ![
          "current",
          "verified",
          "bound",
          "excluded",
          "collection-only",
        ].includes(site.status)
      ) {
        const detail =
          site.error ??
          (site.unread?.length ? `unread ${site.unread.join(", ")}` : "");
        const problem = [
          site.status,
          site.access === "open" ? null : site.access,
          detail,
        ]
          .filter(Boolean)
          .join(" · ");
        const targets = groups.get(problem) ?? [];
        targets.push([site.target, site.destination].filter(Boolean).join("/"));
        groups.set(problem, targets);
      }
    for (const [problem, targets] of groups) {
      report.gaps.push(
        `${targets.length > 3 ? `${targets.length} sites` : targets.join(", ")} · ${problem}`,
      );
    }
    report.outcome =
      invalid || unknown
        ? "unobserved"
        : report.gaps.length
          ? "attention"
          : options.preflight
            ? "ready"
            : scheduled
              ? "current"
              : "verified";
  } catch (error) {
    verified.length = 0;
    routes.length = 0;
    for (const s of report.sites)
      if (
        [
          "current",
          "verified",
          "bound",
          "excluded",
          "collection-only",
        ].includes(s.status)
      )
        s.status = "invalid";
    report.gaps.push(reason(error));
  }
  if (options.index && options.compare !== false) {
    for (const site of verified) {
      const { siteId } = site.route.course;
      const row = report.sites.find((s) => s.siteId === siteId);
      if (row)
        row.changed = options.index.acceptEditions(
          siteId,
          site.entries.map((e) => editionKey(siteId, e)),
        );
    }
  }
  return { report, verified, routes };
}
