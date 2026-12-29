import { realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import {
  independentFile,
  readNoFollow,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import {
  type Course,
  decode,
  digest,
  envelope,
  type Schedule,
  scheduleRecord,
} from "./records.js";

export const access = z.enum([
  "open",
  "empty",
  "locked",
  "refused",
  "login",
  "error",
]);
export type Access = z.infer<typeof access>;
const logRecord = z.object({
  run: scheduleRecord,
  results: z.array(
    z.object({ key: z.string(), status: z.string(), access: z.unknown() }),
  ),
});

export function matches(status: string, value: Access | null) {
  switch (status) {
    case "pending":
    case "excluded":
    case "disabled":
      return value === null;
    case "refused":
      return value === "locked" || value === "refused";
    case "failed":
      return value === "login" || value === "error";
    case "complete":
      return value === "open" || value === "empty";
    case "partial":
      return value === "open" || value === "empty" || value === "login";
    default:
      return false;
  }
}

async function artifact(
  root: string,
  components: string[],
  limit = 1024 * 1024,
) {
  if ((await realpath(root)) !== root || resolve(root) !== root)
    throw new Error("Use the ordinary producer directory.");
  const path = await resolveSafeFile(root, components, "Producer attempt");
  await independentFile(path);
  return readNoFollow(path, limit);
}

export async function dailyAccess(
  path: string,
  run: Schedule,
  courses: Course[],
) {
  if (!run.attemptId || !run.finishedAt || run.status === "skipped") return;
  const read = () =>
    artifact(
      dirname(path),
      ["logs", `${run.attemptId}.json`],
      32 * 1024 * 1024,
    );
  const raw = await read();
  const log = decode(raw, logRecord, "scheduled daily log");
  const active = new Set(courses.filter((c) => c.enabled).map((c) => c.key));
  if (
    !isDeepStrictEqual(log.run, run) ||
    log.results.some((row) => !active.has(row.key))
  )
    throw new Error("Daily log and scheduled attempt disagree.");
  return {
    site(course: Course) {
      const row = run.sites.find((s) => s.siteId === course.siteId);
      const results = log.results.filter((r) => r.key === course.key);
      if (row?.status === "pending" && !results.length) return null;
      const [result] = results;
      const value = access.safeParse(result?.access);
      if (
        !row ||
        results.length !== 1 ||
        result?.status !== row.status ||
        !value.success ||
        !matches(row.status, value.data)
      )
        throw new Error("Missing or contradictory daily site result.");
      return value.data;
    },
    async confirm() {
      if ((await read()) !== raw)
        throw new Error("Daily results changed during filing.");
    },
  };
}

export const weeklyRecord = z
  .strictObject({
    ...envelope,
    schemaVersion: z.literal(1),
    kind: z.literal("weekly"),
    status: z.enum(["complete", "partial", "running", "failed", "skipped"]),
    sites: z.array(
      z.strictObject({
        siteId: digest,
        destinationSha256: digest,
        status: z.enum([
          "complete",
          "partial",
          "failed",
          "refused",
          "disabled",
          "pending",
          "excluded",
        ]),
        access: access.nullable(),
        recordingsSha256: digest.nullable(),
      }),
    ),
  })
  .refine((run) => {
    const active = run.sites.filter(
      (s) => s.status !== "excluded" && s.status !== "disabled",
    );
    if (run.status === "running") return run.finishedAt === null;
    if (!run.finishedAt || run.finishedAt < run.startedAt) return false;
    if (run.status === "failed" || run.status === "skipped") return true;
    const complete = active.filter((s) => s.status === "complete").length;
    return (
      complete > 0 &&
      !active.some((s) => s.status === "pending") &&
      (run.status === "complete") === (complete === active.length)
    );
  });

type WeeklyRun = z.infer<typeof weeklyRecord>;
export type WeeklyEvidence = {
  status: "complete" | "partial";
  manifest: string;
  confirm: () => Promise<void>;
};

export function weeklyStatus(
  run: Pick<WeeklyRun, "startedAt" | "finishedAt" | "status">,
  now: Date,
) {
  const hour = 3600000,
    interval = 168 * hour;
  const due =
    Math.floor((now.getTime() - 60 * hour) / interval) * interval + 60 * hour;
  if (
    run.startedAt > now.toISOString() ||
    (run.finishedAt && run.finishedAt > now.toISOString())
  )
    return "future";
  if (Date.parse(run.startedAt) < due)
    return now.getTime() < due + 3 * hour ? "pending" : "missed";
  if (
    run.status === "running" &&
    now.getTime() - Date.parse(run.startedAt) >= 3 * hour
  )
    return "interrupted";
  return run.status;
}

export async function weeklyAttempt(
  path: string,
  courses: Course[],
  now: Date,
) {
  const root = dirname(path);
  const latest = () => artifact(root, ["latest.json"]);
  if (resolve(root, "latest.json") !== path)
    throw new Error("Expected weekly/latest.json.");
  const source = await latest();
  const run = decode(source, weeklyRecord, "weekly attempt");
  const rows = new Map(run.sites.map((s) => [s.siteId, s]));
  if (
    rows.size !== courses.length ||
    rows.size !== run.sites.length ||
    courses.some((course) => {
      const row = rows.get(course.siteId);
      return (
        !row ||
        row.destinationSha256 !== course.destinationSha256 ||
        (row.status === "excluded") === course.enabled ||
        (row.status === "disabled") !==
          (course.enabled && course.visualLessons === false)
      );
    })
  )
    throw new Error("Weekly roster or destination changed.");
  const schedule = weeklyStatus(run, now);
  const frozen = () => artifact(root, [run.attemptId, "run.json"]);
  const committed = ["complete", "partial", "failed"].includes(schedule);
  const confirm = async () => {
    if (
      (await latest()) !== source ||
      (committed && (await frozen()) !== source)
    )
      throw new Error("Weekly attempt changed or is not committed.");
  };
  await confirm();
  return {
    schedule,
    attemptId: run.attemptId,
    async site(course: Course): Promise<{
      status: string;
      access: Access | null;
      evidence?: WeeklyEvidence;
    }> {
      const row = rows.get(course.siteId);
      if (
        !row ||
        !matches(row.status, row.access) ||
        !!row.recordingsSha256 !==
          (row.status === "complete" || row.status === "partial")
      )
        throw new Error("Inconsistent weekly site result.");
      if (!committed || (row.status !== "complete" && row.status !== "partial"))
        return {
          status: committed ? row.status : schedule,
          access: committed ? row.access : null,
        };
      const read = () =>
        artifact(root, [run.attemptId, `${row.siteId}.json`], 16 * 1024 * 1024);
      const manifest = await read();
      if (sha256(manifest) !== row.recordingsSha256)
        throw new Error("Weekly recording digest differs from the attempt.");
      const summary = decode(
        manifest,
        z.object({ siteId: digest, status: z.string() }),
        "weekly recording list",
      );
      if (summary.siteId !== row.siteId || summary.status !== row.status)
        throw new Error("Weekly recording identity or outcome differs.");
      return {
        status: row.status,
        access: row.access,
        evidence: {
          manifest,
          status: row.status,
          confirm: async () => {
            await confirm();
            if ((await read()) !== manifest)
              throw new Error("Weekly recording list changed during filing.");
          },
        },
      };
    },
  };
}
