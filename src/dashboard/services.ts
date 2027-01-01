import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import { check, handoff } from "../curation/lecture-checks.js";
import { feed } from "../curation/register-lectures.js";
import { decode, digest } from "../imports/records.js";
import { nextRefresh, paperStatus } from "../papers/run.js";
import type { Roster } from "./campus.js";
import {
  count,
  exact,
  hour,
  observation,
  optional,
  readLocal,
  receipt,
  showWhen,
  stamp,
  unknown,
} from "./observation.js";

const success = z.strictObject({
  lastAttempt: stamp,
  lastSuccess: stamp.nullable(),
  exitCode: count,
});
const refresh = z.object({
  schemaVersion: z.literal(1),
  services: z.object({ calendar: z.unknown(), tasks: z.unknown() }),
  registration: z.unknown(),
});
export async function refreshServices(root: string, now: Date) {
  const data = await optional(() =>
    receipt(join(root, "state-refresh", "status.json"), refresh),
  );
  const status = (value: unknown, name: string) => {
    const row = success.safeParse(value).data;
    const next = `Check ${name} in the 10-minute refresh job.`;
    if (
      !row ||
      row.lastAttempt > now.toISOString() ||
      (row.lastSuccess && row.lastSuccess > row.lastAttempt) ||
      (!row.exitCode && row.lastAttempt !== row.lastSuccess)
    )
      return unknown(next);
    const state = row.exitCode
      ? "failed"
      : now.getTime() - Date.parse(row.lastAttempt) > hour / 3
        ? "overdue"
        : "current";
    return observation(
      state,
      row.lastAttempt,
      row.lastSuccess,
      state === "current" ? "Every 10 minutes." : next,
    );
  };
  return {
    calendar: status(data?.services.calendar, "Calendar"),
    tasks: status(data?.services.tasks, "Tasks"),
    registration: status(data?.registration, "source registration"),
  };
}

const lectureStatus = z.object({
  schemaVersion: z.literal(1),
  preview: z.literal(false),
  observedAt: stamp,
  targets: z.array(z.string()),
  gaps: z.array(z.string()),
  sources: count,
  published: z.object({ changed: z.boolean(), sha256: digest }).optional(),
});
export async function lectures(
  config: AcademicConfig,
  roster: Roster,
  now: Date,
) {
  const options = config.ntulearn;
  if (!options?.lectureSourcesPath || !roster.approved) return null;
  const current = await receipt(
    join(config.stateRoot, "filing", "lecture-status.json"),
    lectureStatus,
    8 * 1024 * 1024,
  );
  const at = current.observedAt;
  showWhen(now, at, null);
  const targets = roster.sites.filter((t) => t.role === "Lecture");
  const next = "Inspect imports register in Academic OS.";
  if (now.getTime() - Date.parse(at) > hour)
    return observation("overdue", at, null, next);
  if (current.gaps.length || !current.published)
    return observation("review", at, null, next);
  if (!exact([...new Set(targets.map((t) => t.target))], current.targets))
    return null;
  const source = await readLocal(options.lectureSourcesPath, 32 * 1024 * 1024);
  const { sources } = decode(source, feed, "source list");
  const key = sha256(source);
  if (
    key !== current.published.sha256 ||
    current.sources !== sources.length ||
    sources.some(
      (s) =>
        !targets.some((t) => t.siteId === s.siteId && t.target === s.target),
    )
  )
    return null;
  const brief = `${sources.length} registered`;
  if (!options.lectureChecksPath)
    return observation("current", at, at, `${brief}.`);
  const batch = await optional(() =>
    receipt(options.lectureChecksPath as string, handoff, 8 * 1024 * 1024),
  );
  if (!batch || batch.sourcesSha256 !== key)
    return observation(
      "review",
      at,
      null,
      `${brief}. Check the NTULearn notes job for a matching receipt.`,
    );
  const rows = batch.checks.map((c) => check.parse(c));
  if (
    rows.some(
      (r) =>
        !sources.some(
          (s) =>
            s.edition === r.sourceEdition &&
            s.sha256 === r.sourceSha256 &&
            s.siteId === r.siteId &&
            s.target === r.target,
        ),
    )
  )
    return null;
  const compared = new Set(rows.map((r) => r.sourceEdition));
  const pending = sources.filter((s) => !compared.has(s.edition));
  const names = [
    ...new Set(
      targets
        .filter((t) => pending.some((s) => s.siteId === t.siteId))
        .map((t) => t.name),
    ),
  ];
  return observation(
    pending.length ? "pending" : "current",
    at,
    at,
    `${brief} · ${rows.length} checks.${pending.length ? ` ${pending.length} awaiting comparison (${names.join(", ")}).` : ""}`,
  );
}

export async function papers(root: string, roster: Roster, now: Date) {
  const read = (name: string) =>
    optional(async () => {
      const row = await receipt(
        join(root, "papers", `${name}.json`),
        paperStatus,
      );
      showWhen(now, row.checkedAt, row.lastSuccess);
      if (
        row.nextRefresh !== nextRefresh(new Date(row.checkedAt)) ||
        (row.outcome === "ready" &&
          (!row.mirror || row.lastSuccess !== row.checkedAt))
      )
        return null;
      return row;
    });
  const [mirror, filing] = await Promise.all([read("status"), read("filing")]);
  const next = "Check papers status on the Mini.";
  const data = mirror?.mirror;
  const state =
    mirror?.outcome === "failed"
      ? "failed"
      : mirror && mirror.nextRefresh <= now.toISOString()
        ? "overdue"
        : "current";
  const refresh = mirror
    ? observation(
        state,
        mirror.checkedAt,
        mirror.lastSuccess,
        state === "current" && data
          ? `${data.papers.toLocaleString("en-US")} papers · ${(data.bytes / 1e9).toFixed(2)} GB`
          : next,
      )
    : unknown(next);
  const placement = () => {
    if (!filing) return unknown(next);
    const result = (state: "failed" | "review" | "current", detail: string) =>
      observation(state, filing.checkedAt, filing.lastSuccess, detail);
    if (filing.outcome === "failed") return result("failed", next);
    if (
      !data ||
      data.digest !== filing.mirror?.digest ||
      !exact(
        roster.modules,
        filing.targets.map((t) => t.target),
      )
    )
      return unknown("Verify the mirror edition and filing targets.");
    const holds = filing.targets
      .filter((t) => t.failed || t.held)
      .map((t) => t.target.split("/")[1]);
    if (holds.length || filing.outcome !== "ready")
      return result(
        "review",
        `${holds.join(", ")} · Preview papers file to review held finals.`,
      );
    return result(
      "current",
      `${filing.targets.length} Modules checked · ${filing.targets.reduce((n, t) => n + t.added, 0)} new finals.`,
    );
  };
  return { refresh, filing: placement(), next: mirror?.nextRefresh ?? null };
}
