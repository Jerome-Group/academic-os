import { basename, join, extname } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import {
  parseFinalQuestionsPath,
  finalAcademicYears,
  isNamedFinal,
} from "../contract/final-paper-identity.js";
import type { PaperBinding } from "../contract/numbered-record-identity.js";
import { isDirectoryName, isRecord } from "../conformance/value-shape.js";
import {
  numberedRecordId,
  readRecordHeader,
} from "../contract/numbered-record.js";
import { readStrictJson } from "../controls/strict-json.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { OperationalError } from "../operational-error.js";

export const pastPaperRecords = ["70 Learning", "40 Past Papers", "records"];
const reference = z
  .string()
  .min(1)
  .max(1600)
  .refine(
    (text) =>
      !/\p{C}/u.test(text) &&
      text
        .split("/")
        .every((part) => isDirectoryName(part) && !part.startsWith(".")),
  );
const entry = z.strictObject({
  record: z
    .string()
    .refine((name) => isDirectoryName(name) && !!numberedRecordId(name)),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  moves: z.array(z.strictObject({ from: reference, to: reference })).min(1),
});
const ledger = z.strictObject({
  version: z.literal(1),
  records: z.array(entry),
});
export type RecordRenames = ReadonlyMap<string, z.infer<typeof entry>>;

function invalid(): never {
  throw new OperationalError(
    "invalid-target",
    "Check the exact past-paper record, its digest and its original references against file-renames.json.",
  );
}

export async function readRecordRenames(
  root: string,
  papers: readonly PaperBinding[] = [],
): Promise<RecordRenames | undefined> {
  const parts = [...pastPaperRecords, "file-renames.json"];
  if (!(await optionalLstat(join(root, ...parts)))) return;
  const bytes = await readSafeFile(root, parts, "Past-paper renames");
  const json = readStrictJson(Buffer.from(bytes), parts.join("/"));
  if (json.kind !== "read") invalid();
  const parsed = ledger.safeParse(json.value);
  if (!parsed.success) invalid();
  const records = new Map<string, z.infer<typeof entry>>();
  for (const row of parsed.data.records) {
    if (
      records.has(row.record) ||
      new Set(row.moves.map(({ from }) => from)).size !== row.moves.length ||
      row.moves.some(({ from, to }) => from === to)
    )
      invalid();
    for (const { from, to } of row.moves) {
      const old = parseFinalQuestionsPath(from);
      const current = parseFinalQuestionsPath(to);
      if (!old && !current) {
        if (
          extname(from) !== extname(to) ||
          (!extname(from) && (isNamedFinal(from) || isNamedFinal(to)))
        )
          invalid();
        continue;
      }
      const paper = papers.find((candidate) => candidate.questions === to);
      if (
        !old ||
        !current ||
        !paper ||
        old.codes.join("_") !== current.codes.join("_") ||
        old.qualifier !== current.qualifier ||
        !finalAcademicYears(old, `${paper.startYear}-${paper.endYear}`)
      )
        invalid();
    }
    records.set(row.record, row);
  }
  return records;
}

export function requireRenameSources(
  index: RecordRenames | undefined,
  records: readonly { path: string }[],
) {
  if (!index) return;
  const files = new Set(records.map(({ path }) => basename(path)));
  for (const name of index.keys()) if (!files.has(name)) invalid();
}

export function locatedRecord(
  path: string,
  body: string,
  index?: RecordRenames,
) {
  const header = readRecordHeader(body);
  const row = index?.get(basename(path));
  if (!row) return header;
  if (
    !header ||
    sha256(body) !== row.sha256 ||
    body.includes("<!-- academic-finish:")
  )
    invalid();
  const paths = new Map(row.moves.map(({ from, to }) => [from, to]));
  const used = new Set<string>();
  function resolve(value: unknown) {
    if (typeof value !== "string" || !paths.has(value)) return value;
    used.add(value);
    return paths.get(value);
  }
  const { fields } = header;
  if (fields.target !== undefined) fields.target = resolve(fields.target);
  if (Array.isArray(fields.sources))
    for (const source of fields.sources)
      if (isRecord(source)) source.file = resolve(source.file);
  if (used.size !== paths.size) invalid();
  return header;
}
