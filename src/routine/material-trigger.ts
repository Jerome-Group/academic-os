import { join } from "node:path";
import { z } from "zod";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { readBoard } from "../curation/owner.js";
import { observeImports, type VerifiedSite } from "../imports/observe.js";
import { decode, digest, editionKey } from "../imports/records.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { withMorningIndex } from "./morning-index.js";

const baseline = z.object({
  started: z.iso.datetime(),
  attempt: z.string().nullable(),
  sites: z.record(digest, z.array(digest)),
});
export const materialCheck = z.object({
  at: z.iso.datetime(),
  attempt: z.string().nullable(),
  previous: z.string().nullable(),
  dispatched: z.iso.datetime().nullable(),
  added: z.number().int().nonnegative(),
  unchanged: z.array(digest),
});
const keys = (site: VerifiedSite) =>
  site.entries.map((e) => editionKey(site.route.course.siteId, e)).sort();
export async function recordFiling(
  directory: string,
  now: Date,
  attempt: string | null,
  sites: VerifiedSite[],
) {
  const data = {
    started: now.toISOString(),
    attempt,
    sites: Object.fromEntries(
      sites.map((s) => [s.route.course.siteId, keys(s)]),
    ),
  };
  await writeFileAtomically(
    join(directory, "material-baseline.json"),
    JSON.stringify(data),
    0o600,
  );
}
async function read<T>(path: string, schema: z.ZodType<T>) {
  if (!(await optionalLstat(path))) return null;
  return decode(
    await readNoFollow(path, 32 * 1024 * 1024),
    schema,
    "material checkpoint",
  );
}
export async function materialDemand(
  directory: string,
  now: Date,
  attempt: string | null,
  verified: VerifiedSite[],
) {
  const before = await read(
    join(directory, "material-baseline.json"),
    baseline,
  );
  const path = join(directory, "material-check.json");
  const last = await read(path, materialCheck);
  const start = Math.max(
    before ? Date.parse(before.started) : 0,
    last?.dispatched ? Date.parse(last.dispatched) : 0,
  );
  if (start > now.getTime())
    throw new Error("Check the material refresh clock.");
  const unchanged: string[] = [];
  let added = 0;
  let corrections = false;
  for (const site of verified) {
    const id = site.route.course.siteId;
    const prior = before?.sites[id];
    const current = keys(site);
    if (site.route.kind === "module") {
      const board = await readBoard(directory, id, site.route.target);
      if (
        board.rows.some(
          (row) =>
            row.pending &&
            row.available &&
            (row.requested || (row.note && !row.issue)),
        )
      )
        corrections = true;
    }
    const known = new Set(prior);
    added += current.filter((k) => !known.has(k)).length;
    if (
      prior &&
      prior.length === current.length &&
      prior.every((k, i) => k === current[i])
    )
      unchanged.push(id);
  }
  const due = (added > 0 || corrections) && now.getTime() - start >= 3600000;
  const at = now.toISOString();
  await writeFileAtomically(
    path,
    JSON.stringify({
      at,
      attempt,
      previous: before?.attempt ?? null,
      unchanged,
      added,
      dispatched: due ? at : (last?.dispatched ?? null),
    }),
    0o600,
  );
  return due;
}
export async function filingDue(config: AcademicConfig, now: Date) {
  return withMorningIndex(
    await resolveStateRoot(config),
    now,
    false,
    async (index, directory) => {
      const { verified, report } = await observeImports(config, now, {
        index,
        compare: false,
      });
      if (
        !report.attemptId ||
        (report.outcome === "unobserved" && !verified.length)
      )
        throw new Error("Check the material pull.");
      return materialDemand(directory, now, report.attemptId, verified);
    },
    "filing",
  );
}
