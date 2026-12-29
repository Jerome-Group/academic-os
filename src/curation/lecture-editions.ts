import { execFile } from "node:child_process";
import { opendir, realpath } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { artifactHomes } from "../contract/artifact-homes.js";
import { editionKey } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { hashMaterializedSource } from "../mounted/hash-materialized-source.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { excerpt } from "./evidence.js";
import { sha } from "./gallery-lesson.js";
import {
  checkDestination,
  localIdentity,
  localSite,
  type RecordRow,
  record,
} from "./records.js";
import { relate, type StudyMap } from "./relationships.js";

const folder = artifactHomes.lecture;
const run = promisify(execFile);
export const sourceRow = z.strictObject({
  siteId: sha,
  target: z.string().min(1),
  path: z.string().min(1),
  sha256: sha,
  edition: sha,
  role: z.enum(["lecture", "annotation", "revision"]),
  week: z.int().min(1).max(13).nullable(),
  topic: z.string().min(1).max(256).nullable(),
  relatedEdition: sha.nullable(),
});
export type LectureSource = z.infer<typeof sourceRow>;
export type LectureBinding = {
  siteId: string;
  target: string;
  root: string;
  code: string;
};
type Paper = {
  path: string;
  digest: string;
  cover: string;
  head: string;
  pages: number;
};
type Indexed = Paper & { row: RecordRow; units: string[] };

async function inspect(
  root: string,
  path: string,
  index: MorningIndex,
  directory: string,
) {
  const stamp = () => fileStamp(root, path, true);
  const checked = await stamp();
  const { digest, value } = await index.observe(
    `lecture-pdf/3/${root}/${path}`,
    stamp,
    async () => {
      const { sha256: digest } = await hashMaterializedSource(root, path);
      const actual = join(root, path);
      const info = await run("/opt/homebrew/bin/pdfinfo", [actual], {
        timeout: 15000,
        maxBuffer: 256 * 1024,
      });
      const pages = Number(/^Pages:\s+(\d+)$/mu.exec(info.stdout)?.[1]);
      if (!Number.isSafeInteger(pages) || pages < 1)
        throw new Error("Cannot confirm PDF page count.");
      const cover = (await excerpt(actual, directory))
        .replace(/^PDF contains ink or annotation objects\. /u, "")
        .replace(/\s+/gu, " ")
        .trim()
        .slice(0, 900);
      let head = cover;
      if (pages > 1 && head.length < 130) {
        const second = await run(
          "/opt/homebrew/bin/pdftotext",
          ["-f", "2", "-l", "2", actual, "-"],
          { timeout: 15000, maxBuffer: 1024 * 1024 },
        );
        head = `${head} ${second.stdout.replace(/\s+/gu, " ").trim()}`
          .trim()
          .slice(0, 900);
      }
      return { digest, value: { cover, head, pages } };
    },
  );
  return {
    paper: { path, digest, ...value },
    confirm: async () => {
      if ((await stamp()) !== checked)
        throw new Error(`Source changed during registration. Recheck ${path}.`);
    },
  };
}
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const title = (p: string) =>
  basename(p, ".pdf")
    .replace(
      /_(?:Annotated|Revised|Corrected|Revision)(?:_University_Copy|_Edition[a-f0-9]+)?$/iu,
      "",
    )
    .replace(/_Edition[a-f0-9]+$/iu, "");
function variant(p: string) {
  if (/_Annotated(?:_University_Copy|_Edition[a-f0-9]+)?\.pdf$/iu.test(p))
    return "annotation";
  if (/_(?:Revised|Corrected|Revision)(?:_Edition[a-f0-9]+)?\.pdf$/iu.test(p))
    return "revision";
  return "lecture";
}
function matches(parent: Paper, next: Paper) {
  const before = key(parent.head);
  const after = key(next.head);
  if (before.length < 32 || after.length < 32) return false;
  const words = new Set(before.split(" ").filter((w) => w.length > 2));
  const printed = new Set(after.split(" ").filter((w) => w.length > 2));
  const shared = [...words].filter((w) => printed.has(w)).length;
  return (
    (before === after && words.size >= 5) ||
    (shared >= 10 && shared >= 0.8 * Math.max(words.size, printed.size))
  );
}
function printedWeek(s: string) {
  const values = new Set(
    [...s.matchAll(/\bweek\s*0?([1-9]|1[0-3])\b/giu)].map((m) => Number(m[1])),
  );
  return values.size === 1 ? [...values][0] : undefined;
}
function unitWeek(name: string) {
  return (
    Number(/^(?:Teaching )?Week 0?([1-9]|1[0-3])$/iu.exec(name)?.[1]) ||
    undefined
  );
}
function verifyWeeks(map: StudyMap, units: string[], paper: Paper) {
  const week = printedWeek(paper.cover);
  for (const { unit, source } of map.units) {
    if (!units.includes(unit)) continue;
    const label = unitWeek(unit);
    const weeks = source.teaching_weeks;
    if (
      (label && weeks?.length && !weeks.includes(label)) ||
      (week &&
        ((label && week !== label) || (weeks?.length && !weeks.includes(week))))
    )
      throw new Error(
        "Verify the printed week against the mapped teaching weeks.",
      );
  }
}
function context(map: StudyMap, p: Indexed) {
  const units = map.units.filter((u) => p.units.includes(u.unit));
  const weeks = new Set(
    units
      .flatMap((u) => u.source.teaching_weeks ?? [unitWeek(u.unit)])
      .filter((i): i is number => typeof i === "number"),
  );
  const printed = printedWeek(p.cover);
  if (printed && !weeks.size) weeks.add(printed);
  const topic = /^.*?_Topic_\d+_(.+)$/u
    .exec(title(p.path))?.[1]
    ?.replaceAll("_", " ");
  const named = units.flatMap((u) =>
    u.source.topics.filter(
      (t) => key(t).length >= 8 && key(p.head).includes(key(t)),
    ),
  );
  return {
    week: weeks.size === 1 ? ([...weeks][0] ?? null) : null,
    topic:
      (
        topic ??
        (named.length === 1
          ? named[0]
          : units.length === 1
            ? units[0]?.unit === "Course materials" ||
              unitWeek(units[0]?.unit ?? "")
              ? undefined
              : units[0]?.unit
            : undefined)
      )?.slice(0, 256) ?? null,
  };
}
function originalUnits(code: string, p: Paper, map: StudyMap) {
  const week = printedWeek(p.cover);
  const named = Number(
    /_(?:Week|Lecture)_0?(\d+)(?:_|\.pdf)/iu.exec(p.path)?.[1],
  );
  if (week && named && named !== week)
    throw new Error("Filename and printed week differ.");
  const filed = map.units.filter((u) => u.source.lectures.includes(p.path));
  if (!key(p.cover).split(" ").includes(code.toLowerCase()))
    throw new Error("Confirm the printed course code.");
  if (filed.length) return filed.map((u) => u.unit);
  const candidates = map.units.filter((u) => week && unitWeek(u.unit) === week);
  if (
    !week ||
    named !== week ||
    candidates.length !== 1 ||
    !/\blectures?\b/iu.test(p.head) ||
    !candidates[0]?.source.topics.some(
      (topic) => key(topic).length >= 8 && key(p.head).includes(key(topic)),
    )
  )
    throw new Error("Confirm the course, printed week and Source Map unit.");
  return candidates.map((u) => u.unit);
}
function localRow(
  b: LectureBinding,
  p: Paper,
  existing: Indexed[],
  map: StudyMap,
  now: Date,
): Indexed {
  const { target, code } = b;
  const role = variant(p.path);
  const other = [...p.cover.matchAll(/\b[A-Z]{2,4}\d{4}[A-Z]?\b/gu)].some(
    (m) => !m[0].startsWith("AY") && m[0] !== code,
  );
  if (
    other ||
    /_(?:Personal|Private|Draft|Copy|Solutions?|Tutorial|Exam|Grades?|Answers?|Feedback)(?:_|\.)/iu.test(
      basename(p.path).replace("_University_Copy", ""),
    ) ||
    /\b(?:test|exam|tutorial)\s*(?:questions|solutions|answers)\b/iu.test(
      p.head,
    )
  )
    throw new Error(
      "Check provenance and course before registering this copy.",
    );
  const candidates = existing.filter(
    (v) =>
      title(v.path) === title(p.path) &&
      v.row.placement?.role !== "annotated" &&
      v.row.local?.role !== "revision",
  );
  const parent = role === "lecture" ? undefined : candidates[0];
  if (
    role !== "lecture" &&
    (!parent ||
      candidates.length !== 1 ||
      !matches(parent, p) ||
      (printedWeek(p.cover) &&
        printedWeek(parent.cover) &&
        printedWeek(p.cover) !== printedWeek(parent.cover)))
  )
    throw new Error(
      "Confirm one original lecture and matching printed content.",
    );
  if (role === "lecture" && candidates.length)
    throw new Error("Confirm the edition of the existing lecture.");
  const units = parent?.units ?? originalUnits(code, p, map);
  verifyWeeks(map, units, p);
  const original = map.units.filter((u) => u.source.lectures.includes(p.path));
  if (original.some((u) => !units.includes(u.unit)))
    throw new Error("Resolve the conflicting Source Map relationship.");
  const siteId = localSite(target);
  const source = {
    sourceIdentity: localIdentity(target, p.path),
    sha256: p.digest,
    version: p.digest,
  };
  const row = record.parse({
    ...source,
    schema_version: 4,
    siteId,
    attempt: null,
    kind: "attachment",
    relativePath: p.path,
    timestamp: now.toISOString(),
    edition: editionKey(siteId, source),
    decision: "curated",
    local: {
      target,
      boundSite: b.siteId,
      role,
      relatedEdition: parent?.row.edition ?? null,
    },
    evidence: parent
      ? "Matching printed content and registered lecture edition."
      : "Local lecture, course and teaching unit verified.",
    placement: {
      destination: p.path,
      section: "lectures",
      role: role === "annotation" ? "annotated" : "lecture",
      units,
      block: "",
      locator: "Whole local lecture PDF",
    },
  });
  return { ...p, row, units };
}

export async function lectureEditions(
  b: LectureBinding,
  definition: string,
  map: StudyMap,
  rows: RecordRow[],
  index: MorningIndex,
  directory: string,
  now: Date,
) {
  const { code, target, root, siteId } = b;
  const gaps: string[] = [],
    duplicates: string[] = [],
    added: RecordRow[] = [],
    eligible: Indexed[] = [];
  const checks: Array<() => Promise<void>> = [];
  const catalog = new Map<string, RecordRow[]>();
  const candidates = new Set<string>();
  const home = join(root, folder);
  if (await optionalLstat(home)) {
    if ((await realpath(home)) !== home)
      throw new Error("Check lecture folder identity.");
    const queue: string[] = [folder];
    for (const dir of queue) {
      const path = join(root, dir);
      if ((await realpath(path)) !== path)
        throw new Error("Lecture folder moved.");
      for await (const entry of await opendir(path)) {
        if (entry.name.startsWith(".") || entry.name === "build") continue;
        const relative = join(dir, entry.name);
        if (entry.isSymbolicLink())
          gaps.push(`${relative} · Use the original file or folder.`);
        else if (
          entry.isDirectory() &&
          !/\b(?:drafts?|private|personal|working)\b/iu.test(entry.name)
        )
          queue.push(relative);
        else if (entry.isFile() && /\.pdf$/iu.test(entry.name))
          candidates.add(relative);
      }
    }
  }
  for (const row of rows) {
    const path = row.placement?.destination;
    if (!path?.startsWith(`${folder}/`) || !/\.pdf$/iu.test(path)) continue;
    const list = catalog.get(path) ?? [];
    list.push(row);
    catalog.set(path, list);
    candidates.add(path);
  }
  const seen = new Set<string>();
  const pending: Paper[] = [];
  for (const path of [...candidates].sort()) {
    try {
      const known = catalog.get(path);
      const row = known?.[0];
      checkDestination(path, code, definition, row?.placement);
      if (
        row &&
        (known?.some(
          (r) =>
            r.sha256 !== row.sha256 ||
            (r.local
              ? r.local.boundSite !== siteId || r.local.target !== target
              : r.siteId !== siteId) ||
            r.placement?.role !== row.placement?.role ||
            r.placement?.section !== row.placement?.section ||
            JSON.stringify(r.placement?.units) !==
              JSON.stringify(row.placement?.units),
        ) ||
          (row.local
            ? row.local.target !== target || row.local.boundSite !== siteId
            : row.siteId !== siteId) ||
          row.kind !== "attachment" ||
          row.placement?.section !== "lectures" ||
          !["lecture", "notes", "annotated"].includes(row.placement.role))
      )
        throw new Error("Verify lecture binding, role and original edition.");
      const { paper, confirm } = await inspect(root, path, index, directory);
      if (row && row.sha256 !== paper.digest)
        throw new Error(
          "Registered lecture bytes changed. Preserve both editions.",
        );
      if (!row) {
        pending.push(paper);
        checks.push(confirm);
        continue;
      }
      const units = map.units
        .filter((u) => u.source.lectures.includes(path))
        .map((u) => u.unit);
      if (
        !units.length ||
        !row.placement?.units.length ||
        !row.placement.units.every((unit) => units.includes(unit)) ||
        !units.every((unit) => row.placement?.units.includes(unit))
      )
        throw new Error("Check the registered lecture in the Source Map.");
      verifyWeeks(map, units, paper);
      if (seen.has(paper.digest)) {
        duplicates.push(path);
        continue;
      }
      eligible.push({ ...paper, units, row });
      checks.push(confirm);
      seen.add(paper.digest);
    } catch (error) {
      gaps.push(`${path} · ${reason(error)}`);
    }
  }
  let mapChanged = false;
  const priority = (p: Paper) =>
    /_Copy\.pdf$/iu.test(p.path) ? 2 : Number(variant(p.path) !== "lecture");
  for (const paper of pending.sort((a, b) => priority(a) - priority(b))) {
    try {
      if (seen.has(paper.digest)) {
        duplicates.push(paper.path);
        continue;
      }
      const local = localRow(b, paper, eligible, map, now);
      if (!local.row.placement) throw new Error("Missing local placement.");
      if (relate(map, local.row.placement)) mapChanged = true;
      seen.add(paper.digest);
      added.push(local.row);
      eligible.push(local);
    } catch (error) {
      gaps.push(`${paper.path} · ${reason(error)}`);
    }
  }
  const sources: LectureSource[] = [];
  const pages = new Map<string, number>();
  const rank = new Map(rows.map((row, i) => [row.edition, i]));
  for (const p of eligible) {
    const { row, path, digest } = p;
    const earlier = eligible
      .filter(
        (q) =>
          q.row.sourceIdentity === row.sourceIdentity &&
          q.row.siteId === row.siteId &&
          (rank.get(q.row.edition) ?? -1) < (rank.get(row.edition) ?? -1),
      )
      .sort(
        (a, b) =>
          (rank.get(b.row.edition) ?? -1) - (rank.get(a.row.edition) ?? -1),
      )[0];
    const role =
      row.local?.role ??
      (earlier
        ? "revision"
        : row.placement?.role === "annotated"
          ? "annotation"
          : "lecture");
    const parents = eligible.filter(
      (q) =>
        q !== p &&
        (title(q.path) === title(path) ||
          p.units.every((u) => q.units.includes(u))) &&
        matches(q, p) &&
        q.row.placement?.role !== "annotated",
    );
    const relatedEdition =
      row.local?.relatedEdition ??
      earlier?.row.edition ??
      (role === "annotation" && parents.length === 1
        ? parents[0]?.row.edition
        : null) ??
      null;
    if (
      role !== "lecture" &&
      (!relatedEdition ||
        !eligible.some(
          (q) =>
            q.row.edition === relatedEdition &&
            q !== p &&
            (!row.local ||
              (q.row.placement?.role !== "annotated" &&
                matches(q, p) &&
                title(q.path) === title(path) &&
                p.units.length === q.units.length &&
                p.units.every((u) => q.units.includes(u)))),
        ))
    ) {
      gaps.push(`${path} · Check the matching original before comparison.`);
      continue;
    }
    pages.set(row.edition, p.pages);
    sources.push(
      sourceRow.parse({
        siteId,
        target,
        path,
        sha256: digest,
        edition: row.edition,
        role,
        relatedEdition,
        ...context(map, p),
      }),
    );
  }
  const ready = new Set(
    sources.filter((s) => !s.relatedEdition).map((s) => s.edition),
  );
  let prior: number;
  do {
    prior = ready.size;
    for (const s of sources)
      if (s.relatedEdition && ready.has(s.relatedEdition)) ready.add(s.edition);
  } while (prior !== ready.size);
  const verified = sources.filter((s) => {
    if (ready.has(s.edition)) return true;
    gaps.push(`${s.path} · Verify the full chain of editions.`);
    return false;
  });
  return {
    sources: verified,
    pages,
    duplicates,
    added,
    mapChanged,
    gaps,
    confirm: async () => {
      for (const f of checks) await f();
    },
  };
}
