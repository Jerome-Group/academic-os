import { basename, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { resolveStateRoot } from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { fileGallery } from "../curation/gallery.js";
import { researchDecisions } from "../curation/research.js";
import { access } from "../imports/attempts.js";
import { verifyBytes } from "../imports/observe.js";
import { decode, digest, receiptRecord } from "../imports/records.js";
import type { Route } from "../imports/targets.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { count, receipt, stamp } from "./observation.js";
import type { Selection } from "./selection.js";

const outcome = z.object({
  ok: z.boolean(),
  attemptId: z.uuidv4(),
  status: z.string(),
  acquisition: z.string(),
  results: z
    .array(
      z.object({
        key: z.string(),
        access,
        status: z.string(),
        needsLogin: z.boolean().optional(),
        media: z.object({ status: z.string() }).optional(),
      }),
    )
    .max(1),
  elapsedMs: z.object({ acquisition: count, filing: count, index: count }),
  filing: z.object({ status: z.string(), report: z.string().optional() }),
});
const manual = outcome.extend({
  config: digest,
  key: z.string(),
  current: z.null(),
  finishedAt: stamp,
});
const paths = z.array(z.string());
const copy = z.object({ target: z.string(), placed: paths, recorded: count });
const filing = z.object({
  mode: z.literal("manual"),
  preview: z.literal(false),
  gaps: paths,
  imports: z.object({
    sites: z.tuple([
      z.object({
        key: z.string(),
        siteId: digest,
        target: z.string(),
        destination: z.string(),
        status: z.string(),
        finishedAt: stamp,
        entries: count.optional(),
      }),
    ]),
  }),
  profiles: z
    .array(
      z.object({ target: z.string(), preview: z.literal(false), gaps: paths }),
    )
    .max(1),
  modules: z
    .array(
      copy.extend({
        key: z.string(),
        issues: z.array(z.unknown()),
        files: paths,
      }),
    )
    .max(1),
  research: z.array(copy.extend({ pending: z.array(z.unknown()) })).max(1),
  galleries: z
    .array(
      z.object({
        key: z.string(),
        target: z.string(),
        changed: count,
        files: paths,
      }),
    )
    .max(1),
});
const limit = 32 * 1024 * 1024;

function requireMatch(ok: unknown): asserts ok {
  if (!ok) throw new Error("Check the current manual attempt.");
}
const folders = new Set([
  "10 Learning Materials",
  "20 Tutorials",
  "30 Assessments",
  "40 Projects and Labs",
  "90 Resources",
  "10 Source Materials",
  "Media Gallery",
]);

async function destinations(route: Route, placed: string[]) {
  const found = new Set<string>();
  if (!placed.length) return [];
  const read = (path: string) =>
    readSafeFile(route.root, path.split("/"), "Register");
  const copies = new Map<string, string>();
  if (route.kind === "module") {
    const rows = moduleDecisions(
      await read(writtenControlPaths.curationRegister),
    );
    for (const row of rows.values())
      if (row.siteId === route.course.siteId && row.placement)
        copies.set(row.placement.destination, row.pageSha256 ?? row.sha256);
  } else {
    const rows = researchDecisions(
      await read(researchProjectControlPaths.sourceRegister),
      route.course.courseId,
      route.profile,
    );
    for (const row of rows)
      if (!row.equivalent) copies.set(row.destination, row.digest);
  }
  for (const relativePath of placed) {
    const sha256 = copies.get(relativePath);
    requireMatch(sha256);
    await verifyBytes(
      route.root,
      { relativePath, sha256, bytes: null },
      "academic-copy",
    );
    const folder = relativePath.split("/")[0];
    if (folder && folders.has(folder)) found.add(folder);
  }
  return [...found].sort();
}

export async function delivered(
  plan: Selection,
  route: Route,
  output: string,
  code: number,
  started: string,
  now: string,
) {
  const result = decode(output, outcome, "manual pull");
  const run = await receipt(
    join(plan.directory, "Manual import.json"),
    manual,
    limit,
  );
  const { course } = route;
  const site = result.results[0];
  requireMatch(
    run.config === plan.courses &&
      run.key === course.key &&
      run.finishedAt >= started &&
      run.finishedAt <= now &&
      (code === 0) === run.ok &&
      isDeepStrictEqual(outcome.parse(run), result) &&
      site?.key === course.key,
  );
  const elapsed = run.elapsedMs;
  if (site.needsLogin || site.access === "login")
    return { status: "Sign in", elapsed } as const;
  if (
    site.access === "locked" ||
    site.access === "refused" ||
    site.access === "error"
  )
    return {
      status:
        site.access === "locked"
          ? "Locked"
          : site.access === "refused"
            ? "No access"
            : "Pull failed",
      elapsed,
    } as const;
  const syncFile = join(course.destination, "Sync status.json");
  const sync = await receipt(syncFile, receiptRecord, 16384);
  requireMatch(
    sync.schemaVersion === 2 &&
      sync.siteId === course.siteId &&
      sync.attemptId === run.attemptId &&
      sync.startedAt >= started &&
      sync.finishedAt &&
      sync.finishedAt <= run.finishedAt &&
      sync.status === site.status,
  );
  const path = join(plan.directory, `Last filing ${course.siteId}.json`);
  if (run.filing.status === "failed")
    return { status: "Filing failed", elapsed } as const;
  requireMatch(run.filing.report === path);
  const report = await receipt(path, filing, limit);
  const [row] = report.imports.sites;
  const [module] = report.modules,
    [research] = report.research,
    [profile] = report.profiles,
    [media] = report.galleries;
  requireMatch(
    row.key === course.key &&
      row.siteId === course.siteId &&
      row.finishedAt === sync.finishedAt &&
      row.target === route.target &&
      row.destination === route.destination &&
      run.filing.status === (report.gaps.length ? "gaps" : "complete") &&
      (!media || (media.target === route.target && media.key === course.key)),
  );
  const copies = module ?? research;
  requireMatch(
    copies &&
      copies.target === route.target &&
      (route.kind === "module"
        ? module?.key === course.key &&
          !research &&
          profile?.target === route.target
        : research && !module && !profile && !media),
  );
  const locations = await destinations(route, copies.placed);
  if (media && (media.changed || media.files.length)) {
    const { report: checked } = await fileGallery({
      moduleRoot: route.root,
      code: basename(route.root),
      siteId: course.siteId,
      siteRoot: course.destination,
      stateRoot: join(
        await resolveStateRoot(plan.config),
        "filing",
        sha256(route.root),
      ),
      preview: true,
      confirm: route.confirm,
      publisher: async () => {
        throw new Error("Readback cannot publish.");
      },
    });
    requireMatch(
      checked.status === "complete" &&
        !checked.changed &&
        !checked.issues.length &&
        media.files.length > 0 &&
        isDeepStrictEqual(checked.files, media.files),
    );
    if (media.changed) locations.push("Media Gallery");
  }
  await route.confirm();
  requireMatch(
    isDeepStrictEqual(sync, await receipt(syncFile, receiptRecord, 16384)),
  );
  const complete =
    run.ok &&
    run.status === "complete" &&
    run.acquisition === "complete" &&
    sync.status === "complete" &&
    row.entries ===
      sync.counts.downloaded + sync.counts.skipped + sync.counts.markdown &&
    site.access === "open" &&
    row.status === "verified" &&
    !report.gaps.length &&
    !module?.issues.length &&
    !research?.pending.length &&
    !profile?.gaps.length;
  const empty =
    site.access === "empty" &&
    sync.status === "partial" &&
    sync.verification === "passed" &&
    sync.counts.failures === 1 &&
    sync.counts.uncopied === 0 &&
    sync.unread.length === 0 &&
    sync.counts.downloaded + sync.counts.skipped + sync.counts.markdown === 0 &&
    row.status === "partial" &&
    row.entries === 0 &&
    !copies.placed.length &&
    !module?.issues.length &&
    !research?.pending.length &&
    !profile?.gaps.length &&
    report.gaps.length === 1;
  const status = complete
    ? "Verified"
    : empty
      ? "Empty"
      : profile?.gaps.length
        ? "Profile review"
        : research?.pending.length
          ? "Citation review"
          : module?.issues.length
            ? "Placement review"
            : "Partial";
  return {
    status,
    elapsed,
    placed: copies.placed.length,
    recorded: copies.recorded,
    lessons: media?.changed ?? 0,
    locations,
  } as const;
}
