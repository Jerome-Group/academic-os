import { isAbsolute } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { readStrictJson } from "../controls/strict-json.js";

export const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const count = z.int().nonnegative();
const instant = z.iso
  .datetime({ precision: 3 })
  .refine((s) => new Date(s).toISOString() === s);
export const envelope = {
  schemaVersion: z.literal(2),
  producer: z.literal("ntulearn"),
  startedAt: instant,
  finishedAt: instant.nullable(),
  attemptId: z.uuidv4(),
};

export function decode<T>(
  source: string,
  schema: z.ZodType<T>,
  label: string,
): T {
  const result = readStrictJson(Buffer.from(source), label, 32 * 1024 * 1024);
  if (result.kind === "read") {
    const parsed = schema.safeParse(result.value);
    if (parsed.success) return parsed.data;
  }
  throw new Error(`Invalid ${label}.`);
}
const configuredSite = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .refine((s) => s.toLowerCase() !== "all"),
  courseId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u),
  destination: z
    .string()
    .trim()
    .max(4096)
    .refine((path) => isAbsolute(path) && !path.includes("\0")),
  enabled: z.boolean().default(false),
  visualLessons: z.boolean().optional(),
  module: z.string().min(1).optional(),
});
export const settings = z.object({
  libraryRoot: z.string().refine(isAbsolute),
  courses: z.array(configuredSite).max(1000),
});
export type Course = z.infer<typeof configuredSite> & {
  siteId: string;
  destinationSha256: string;
};

function distinct(values: string[]) {
  return new Set(values).size === values.length;
}
const scheduledSite = z.strictObject({
  siteId: digest,
  destinationSha256: digest,
  status: z.enum([
    "excluded",
    "pending",
    "complete",
    "partial",
    "failed",
    "refused",
  ]),
});
export const scheduleRecord = z
  .strictObject({
    ...envelope,
    attemptId: envelope.attemptId.nullable(),
    startedAt: instant.nullable(),
    status: z.enum([
      "unrun",
      "running",
      "complete",
      "partial",
      "failed",
      "skipped",
    ]),
    sites: z.array(scheduledSite),
  })
  .refine((run) => {
    const { sites, status, attemptId, startedAt, finishedAt } = run;
    if (
      !distinct(sites.map((s) => s.siteId)) ||
      !distinct(sites.map((s) => s.destinationSha256))
    )
      return false;
    const enabled = sites.filter((s) => s.status !== "excluded");
    const waiting = enabled.every((s) => s.status === "pending");
    if (status === "unrun")
      return waiting && !attemptId && !startedAt && !finishedAt;
    if (!attemptId || !startedAt) return false;
    if (status === "running") return !finishedAt;
    if (!finishedAt || finishedAt < startedAt) return false;
    if (status === "skipped") return waiting;
    if (status === "failed") return true;
    const complete = enabled.filter((s) => s.status === "complete").length;
    return (
      complete > 0 &&
      !enabled.some((s) => s.status === "pending") &&
      (status === "complete") === (complete === enabled.length)
    );
  });
export type Schedule = z.infer<typeof scheduleRecord>;

const receipt = z
  .strictObject({
    ...envelope,
    siteId: digest,
    status: z.enum(["running", "complete", "partial", "refused", "failed"]),
    lastSuccessfulAt: instant.nullable(),
    counts: z.strictObject({
      downloaded: count,
      skipped: count,
      markdown: count,
      failures: count,
      uncopied: count,
    }),
    unread: z
      .array(z.enum(["announcements", "conversations"]))
      .refine((a) => distinct(a) && a.join() === a.toSorted().join()),
    manifestSha256: digest.nullable(),
    verification: z.enum(["pending", "passed", "failed", "skipped"]),
  })
  .refine((r) => {
    const {
      finishedAt,
      startedAt,
      status,
      lastSuccessfulAt,
      counts,
      manifestSha256,
      verification,
    } = r;
    if (finishedAt && finishedAt < startedAt) return false;
    const gaps = counts.failures + counts.uncopied + r.unread.length;
    const files = counts.downloaded + counts.skipped + counts.markdown;
    if (status === "complete")
      return (
        !!finishedAt &&
        lastSuccessfulAt === finishedAt &&
        !!manifestSha256 &&
        verification === "passed" &&
        files > 0 &&
        gaps === 0
      );
    if (lastSuccessfulAt && lastSuccessfulAt > startedAt) return false;
    if (status === "partial")
      return (
        !!finishedAt &&
        !!manifestSha256 &&
        (verification === "failed" || (verification === "passed" && gaps > 0))
      );
    if (manifestSha256 || files || gaps) return false;
    return status === "running"
      ? !finishedAt && verification === "pending"
      : !!finishedAt &&
          (verification === "skipped" ||
            (status === "failed" && verification === "failed"));
  });
export type Receipt = z.infer<typeof receipt>;
export const receiptRecord = z.union([
  receipt,
  z.object({ schemaVersion: z.literal(1), producer: z.literal("ntulearn") }),
]);

export function pathKey(value: string) {
  return value.normalize("NFKC").toLowerCase();
}
const reserved = new Set([
  "course.md",
  "sync status.json",
  "source manifest.json",
  "last synced.md",
  "source editions",
]);
export const edition = z
  .strictObject({
    kind: z.enum(["attachment", "page", "announcement"]),
    sourceIdentity: digest,
    version: digest,
    sha256: digest,
    bytes: count,
    relativePath: z
      .string()
      .min(1)
      .max(4096)
      .refine((value) => {
        const parts = pathKey(value).split("/");
        return (
          !reserved.has(parts[0] ?? "") &&
          !/[\\\0]/u.test(value) &&
          parts.every(
            (s) => s && !s.startsWith(".") && !/\.part-[a-f0-9-]{36}$/u.test(s),
          )
        );
      }),
  })
  .refine((e) => e.kind !== "attachment" || e.version === e.sha256);
export type Edition = z.infer<typeof edition>;

export function editionKey(
  siteId: string,
  entry: Pick<Edition, "sourceIdentity" | "version" | "sha256">,
) {
  return sha256(
    JSON.stringify([siteId, entry.sourceIdentity, entry.version, entry.sha256]),
  );
}

export const manifestRecord = z
  .strictObject({
    schemaVersion: z.literal(1),
    siteId: digest,
    attemptId: envelope.attemptId,
    entries: z.array(edition),
  })
  .refine(
    ({ entries }) =>
      distinct(entries.map((e) => e.sourceIdentity)) &&
      distinct(entries.map((e) => pathKey(e.relativePath))),
  );

const day = 86_400_000,
  grace = 30 * 60_000;
export function sameCourses(
  run: {
    sites: { siteId: string; destinationSha256: string; status: string }[];
  },
  courses: Course[],
) {
  const rows = new Map(run.sites.map((s) => [s.siteId, s]));
  return (
    courses.length === rows.size &&
    courses.every((site) => {
      const row = rows.get(site.siteId);
      return (
        row?.destinationSha256 === site.destinationSha256 &&
        (row.status === "excluded") !== site.enabled
      );
    })
  );
}
export function scheduleStatus(run: Schedule, now: Date) {
  const time = now.getTime();
  // 05:00 Singapore falls at 21:00 UTC on the previous day.
  const due = Math.floor((time + 3 * 3600000) / day) * day - 3 * 3600000;
  const started = run.startedAt ? Date.parse(run.startedAt) : 0;
  if (started > time || (run.finishedAt && Date.parse(run.finishedAt) > time))
    return "future";
  if (started < due) return time < due + grace ? "pending" : "missed";
  if (run.status === "running" && time - started >= grace) return "interrupted";
  if (run.status === "complete" && started >= due + grace) return "catch-up";
  return run.status;
}
