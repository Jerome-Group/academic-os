import { opendir, realpath } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { isCuratedFileName } from "../conformance/curated-filename.js";
import { verifyBytes } from "../imports/observe.js";
import type { Edition } from "../imports/records.js";
import { optionalLstat } from "../mounted/seed-file.js";
import type { Packet } from "./classify.js";
import type { StudyMap } from "./relationships.js";

const tutorial =
  /(?:^|[^a-z])tutorial(?: problem set|\s*&\s*lab)?[\s_-]*0*(\d{1,2})(?!\d|\s*[-–]\s*\d{1,2}(?!\d))/iu;
export const number = (s: string) => s.match(tutorial)?.[1]?.padStart(2, "0");
export const issuedNumber = (path: string) =>
  number(basename(path)) ?? number(path.split("/").at(-2) ?? "");

export function tutorialScope(
  issued: string,
  item: Packet["items"][number],
  units: Packet["units"],
) {
  const candidates = units.flatMap((u) =>
    (u.related ?? [])
      .filter((b) => number(b) === issued)
      .map((block) => ({ unit: u.unit, block })),
  );
  const tracks = new Set(
    candidates.flatMap(
      ({ block }) => block.match(/^([A-Z]{2,6}) Tutorial\b/u)?.[1] ?? [],
    ),
  );
  const text = `${item.name} ${item.body.slice(0, 180)}`.replaceAll("_", " ");
  const matches = [...tracks].filter((track) =>
    new RegExp(
      `\\b${track} +(?:Tutorial|Topic)[ -]*0*${Number(issued)}(?!\\d)`,
      "iu",
    ).test(text),
  );
  if (tracks.size && matches.length !== 1)
    throw new Error(
      "Confirm which tutorial stream owns Tutorial " +
        issued +
        " (" +
        [...tracks].join(", ") +
        ").",
    );
  const prefix = matches[0] ? `${matches[0]} ` : "";
  const block = `${prefix}Tutorial ${issued}`;
  return {
    block,
    units: [
      ...new Set(
        candidates
          .filter((c) => !prefix || c.block.startsWith(prefix))
          .map((c) => c.unit),
      ),
    ],
  };
}

export function relatedUnits(map: StudyMap) {
  return map.units.map(({ unit, source }) => ({
    unit,
    topics: source.topics.slice(0, 7),
    weeks: source.teaching_weeks ?? [],
    related: [
      ...source.tutorials.map((t) =>
        typeof t === "string" ? basename(t) : t.block,
      ),
      ...(map.exercise_sets
        ?.filter((s) => s.units.includes(unit))
        .map((s) => s.block) ?? []),
    ],
  }));
}

export function part(label: string) {
  const token = label
    .match(/\bpart[\s_-]+(\d{1,2}|IV|III|II|I|V)\b/iu)?.[1]
    ?.toUpperCase();
  if (!token) return;
  return (Number(token) || ["", "I", "II", "III", "IV", "V"].indexOf(token))
    .toString()
    .padStart(2, "0");
}

export async function existingCopy(
  root: string,
  home: string,
  code: string,
  entry: Edition,
) {
  const folder = join(root, home);
  if (!(await optionalLstat(folder)) || (await realpath(folder)) !== folder)
    return;
  const suffix = extname(entry.relativePath).toLowerCase();
  const matches: string[] = [];
  for await (const file of await opendir(folder)) {
    if (
      !file.isFile() ||
      !isCuratedFileName(file.name, code) ||
      extname(file.name) !== suffix
    )
      continue;
    const relativePath = join(home, file.name);
    if ((await optionalLstat(join(root, relativePath)))?.size !== entry.bytes)
      continue;
    if (
      await verifyBytes(root, { ...entry, relativePath }, "academic-copy").then(
        () => true,
        () => false,
      )
    )
      matches.push(relativePath);
  }
  if (matches.length > 1)
    throw new Error(
      "Several existing copies match this document. Confirm which one to link.",
    );
  return matches[0];
}
