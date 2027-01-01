import { basename, dirname, extname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { isCuratedFileName } from "../conformance/curated-filename.js";
import {
  decode,
  digest,
  type Edition,
  editionKey,
} from "../imports/records.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import type { RecordRow, Resolution } from "./records.js";

const item = z.strictObject({
  edition: digest,
  title: z.string(),
  issue: z.string(),
  editable: z.boolean(),
  requested: z.string().optional(),
  pending: z.boolean().optional(),
  audit: z.enum(["daily", "weekly", "done"]).optional(),
  confirmed: z.boolean(),
  available: z.boolean(),
});
const board = z.strictObject({
  site: digest,
  target: z.string(),
  rows: z.array(item),
});
type Board = z.infer<typeof board>;
const file = (dir: string, site: string) =>
  join(dir, `owner-${digest.parse(site)}.json`);
export async function readBoard(
  dir: string,
  site: string,
  target: string,
): Promise<Board> {
  const path = file(dir, site);
  if (!(await optionalLstat(path))) return { site, target, rows: [] };
  const { data, checksum } = decode(
    await readNoFollow(path, 32 * 1024 * 1024),
    z.strictObject({ data: board, checksum: digest }),
    "filing review",
  );
  if (
    data.site !== site ||
    data.target !== target ||
    sha256(JSON.stringify(data)) !== checksum
  )
    throw new Error("Check the saved filing review before continuing.");
  return data;
}
export async function saveBoard(dir: string, data: Board) {
  data = board.parse(data);
  await writeFileAtomically(
    file(dir, data.site),
    JSON.stringify({ data, checksum: sha256(JSON.stringify(data)) }),
    0o600,
  );
}
export function requestName(
  data: Board,
  row: Board["rows"][number],
  name: string,
) {
  if (
    !row.editable ||
    !row.available ||
    Buffer.byteLength(name) > 255 ||
    extname(name) !== extname(row.title).toLowerCase() ||
    !isCuratedFileName(name, basename(data.target))
  )
    return false;
  row.requested = name;
  row.pending = true;
  row.confirmed = false;
  return true;
}
const fallback = "90 Resources/00 Unclassified";
export function ownerChoices(
  data: Board,
  prior: Map<string, RecordRow>,
  input: Map<string, Resolution>,
) {
  const choices = new Map(input);
  for (const { edition, requested } of data.rows) {
    if (!requested) continue;
    const previous = prior.get(edition);
    const from = previous?.placement?.destination;
    const destination = join(from ? dirname(from) : fallback, requested);
    choices.set(edition, {
      edition,
      decision: "curated",
      evidence: "Filename confirmed by the owner in Academic OS.",
      ...(previous?.archive ? { archive: previous.archive } : {}),
      ...(from && from !== destination ? { replaces: from } : {}),
      placement: {
        ...(previous?.placement ?? {
          section: "supplementary_materials",
          role: "resource",
          units: ["Course materials"],
          block: "",
          locator: "Whole file",
        }),
        destination,
      },
    });
  }
  return choices;
}
export function refreshBoard(
  data: Board,
  inspected: Set<string>,
  audits: Map<string, "daily" | "weekly" | "done">,
  entries: Edition[],
  current: Map<string, RecordRow>,
  issues: { edition: string; path: string; reason: string }[],
) {
  const rows = new Map(
    data.rows.map((r) => [r.edition, { ...r, available: false }]),
  );
  const problems = new Map(issues.map((i) => [i.edition, i]));
  for (const entry of entries) {
    const edition = editionKey(data.site, entry);
    const old = rows.get(edition);
    const placed = current.get(edition)?.placement?.destination;
    const title = basename(placed ?? entry.relativePath);
    const confirmed = !!placed && old?.requested === title;
    const issue =
      problems.get(edition)?.reason ??
      (old?.audit === "done" &&
      !old.requested &&
      !audits.has(edition) &&
      old.issue
        ? old.issue
        : undefined) ??
      (!confirmed && placed?.startsWith(fallback + "/")
        ? "Unclassified attachment"
        : "");
    if (!issue && !placed && !old?.requested) {
      rows.delete(edition);
      continue;
    }
    rows.set(edition, {
      edition,
      title,
      audit: audits.get(edition) ?? old?.audit,
      issue,
      confirmed,
      requested: old?.requested,
      pending: !!old?.requested && !confirmed,
      available: true,
      editable:
        (!!placed || inspected.has(edition) || !!old?.requested) &&
        entry.kind === "attachment" &&
        !/\.(?:png|jpe?g|mp4|mov|m4v|webm)$/iu.test(title),
    });
  }
  for (const problem of issues) {
    if (!rows.has(problem.edition))
      rows.set(problem.edition, {
        edition: problem.edition,
        title: basename(problem.path),
        issue: problem.reason,
        confirmed: false,
        available: false,
        editable: false,
      });
  }
  data.rows = [...rows.values()].filter(
    (r) => r.available || r.requested || r.issue,
  );
}
