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
import { allowedHomes, type RecordRow, type Resolution } from "./records.js";
import { resourceCategory } from "./resource-categories.js";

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
  folder: z.string().optional(),
  category: z.string().optional(),
  note: z.string().max(600).optional(),
  source: digest.optional(),
  currentFolder: z.string().optional(),
  context: z.string().optional(),
  decision: z.string().optional(),
  evidence: z.string().optional(),
  at: z.string().optional(),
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
export function defaultName(title: string, code: string) {
  if (isCuratedFileName(title, code)) return title;
  const extension = extname(title);
  const words =
    basename(title, extension)
      .replace(/^([A-Z]{2,4}\d{4}[A-Z]?)_/u, "")
      .match(/[A-Za-z0-9]+/gu) ?? [];
  const stem = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("_");
  const proposed = code + "_" + stem + extension.toLowerCase();
  return isCuratedFileName(proposed, code) && Buffer.byteLength(proposed) <= 255
    ? proposed
    : "";
}
export function requestChange(
  data: Board,
  row: Board["rows"][number],
  name: string,
  folder: string,
  category: string,
  note: string,
  definition: string,
) {
  if (
    !row.available ||
    note.length > 600 ||
    /[\p{Cc}]/u.test(note) ||
    (folder && category)
  )
    return false;
  if (folder && !allowedHomes(definition).includes(folder)) return false;
  if (category) {
    try {
      resourceCategory(category, definition, []);
    } catch {
      return false;
    }
  }
  if (!name && !folder && !category) {
    if (!note) return false;
    row.requested = undefined;
    row.pending = true;
    row.confirmed = false;
  } else if (
    !requestName(
      data,
      row,
      name || defaultName(row.title, basename(data.target)),
    )
  )
    return false;
  row.issue = "";
  row.note = note || undefined;
  row.folder = folder || undefined;
  row.category = category || undefined;
  return true;
}
const fallback = "90 Resources/00 Unclassified";
export function ownerChoices(
  data: Board,
  prior: Map<string, RecordRow>,
  input: Map<string, Resolution>,
  definition: string,
  additions: Map<string, string>,
) {
  const choices = new Map(input);
  for (const { edition, requested, folder, category } of data.rows) {
    if (!requested) continue;
    const previous = prior.get(edition);
    const from = previous?.placement?.destination;
    const resource = category
      ? resourceCategory(category, definition, additions.values())
      : undefined;
    if (resource?.addition) additions.set(edition, resource.addition);
    const home = resource?.home ?? folder ?? (from ? dirname(from) : fallback);
    const destination = join(home, requested);
    choices.set(edition, {
      edition,
      decision: "curated",
      evidence: "Placement confirmed by the owner in Academic OS.",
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
    const record = current.get(edition);
    const confirmed = old?.requested
      ? !!placed &&
        old.requested === title &&
        (!old.folder || dirname(placed) === old.folder) &&
        (!old.category ||
          basename(dirname(placed)).slice(3).toLowerCase() ===
            old.category.toLowerCase())
      : !!old?.confirmed;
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

    rows.set(edition, {
      edition,
      title,
      audit: audits.get(edition) ?? old?.audit,
      issue,
      confirmed,
      requested: old?.requested,
      folder: old?.folder,
      category: old?.category,
      note: old?.note,
      source: entry.sourceIdentity,
      currentFolder: placed ? dirname(placed) : undefined,
      context: basename(dirname(entry.relativePath)),
      decision: record?.decision,
      evidence: record?.evidence,
      at: record?.timestamp,
      pending: (!!old?.requested || !!old?.note) && !confirmed,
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
    (r) => r.available || r.requested || r.note || r.issue,
  );
}
