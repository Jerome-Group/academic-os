import { basename, extname } from "node:path";
import type { Answer, Packet } from "./classify.js";
import { issuedNumber, number } from "./companion.js";

type Item = Packet["items"][number];

function week(text: string) {
  return /(?:^|[^a-z])(?:week|wk)[ _-]*0*(\d{1,2})(?!\d|\s*[-–_&/]\s*\d)/iu
    .exec(text)?.[1]
    ?.padStart(2, "0");
}

function title(text: string) {
  return text
    .split(/[^a-z0-9]+/iu)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("_");
}

export function issuedRule(
  item: Item,
  units: Packet["units"],
  code: string,
): Answer | undefined {
  const { name, body, id } = item;
  const label = basename(name, extname(name));
  const header = body.slice(0, 190);
  const issued = issuedNumber(name);
  const printed = number(header);
  const pathWeek = week(name);
  const printedWeek = week(header);
  const heading = header.match(
    /^(?:\d{1,2}\/\d{1,2}\/\d{4} )?([A-Z]{2,4}\d{4}[A-Z]?)(?![a-z\d])/iu,
  )?.[1];
  function hold(evidence: string, missing: string): Answer {
    return {
      id,
      kind: "hold",
      stem: "",
      role: "resource",
      units: [],
      block: "",
      evidence,
      missing,
    };
  }
  if (heading && heading.toUpperCase() !== code.toUpperCase())
    return hold(
      `Printed course ${heading} differs from ${code}.`,
      "confirmation that this edition belongs to this course",
    );
  if (issued && printed && issued !== printed)
    return hold(
      `Tutorial ${issued} conflicts with printed number ${printed}.`,
      "the intended tutorial group",
    );
  if (pathWeek && printedWeek && pathWeek !== printedWeek)
    return hold(
      `Week ${pathWeek} conflicts with printed week ${printedWeek}.`,
      "the teaching unit for this edition",
    );
  const different = item.duplicates?.find(
    (other) => week(other) && week(other) !== pathWeek,
  );
  if (pathWeek && different)
    return hold(
      `Identical bytes carry another week in ${different}.`,
      "confirmation of shared scope",
    );
  if (/annotat|ink or annotation/iu.test(`${header} ${label}`)) return;
  const result: Answer = {
    id,
    kind: "lecture",
    role: "lecture",
    block: "",
    units: [],
    stem: "",
    evidence: "",
    missing: "",
  };
  const protect = /\b(?:hints?|worked|solutions?|answers?|key)\b/iu;
  const labelText = label.replace(/[_-]+/gu, " ");
  const topic =
    /(?:^|\/)Topic\s+(\d{1,2})[. :_-]+([a-z][a-z -]{2,80})\//iu.exec(name);
  if (topic?.[1] && topic[2] && !protect.test(`${labelText} ${header}`)) {
    const description = topic[2].trim();
    const same = (s: string) =>
      s.toLowerCase().includes(description.toLowerCase());
    const matches = units.filter((u) => [u.unit, ...u.topics].some(same));
    if (same(labelText) && same(header) && matches.length <= 1)
      return {
        ...result,
        stem: `Topic_${topic[1].padStart(2, "0")}_${title(description)}`,
        units: [matches[0]?.unit ?? "Course materials"],
        evidence: `Printed topic and folder agree on ${description}.`,
      };
  }
  if (
    /(?:^|\/)(?:group[ _-]+)?project(?:s|\b|_)/iu.test(name) &&
    /\bproject\b/iu.test(header) &&
    /\b(?:approach(?:es)?|proposal|rubric|brief|instructions)\b/iu.test(
      header,
    ) &&
    !protect.test(labelText) &&
    !/\b(?:answers?|worked|solution key|solutions)\b/iu.test(header)
  )
    return {
      ...result,
      kind: "project",
      role: "resource",
      stem: title(label),
      evidence:
        "Project instructions or rubric in the project collection. " +
        header.slice(0, 96),
    };
  if (
    /\bindividual assignment\b/iu.test(labelText) &&
    /\bindividual assignment\b/iu.test(header) &&
    !protect.test(`${labelText} ${header}`)
  )
    return {
      ...result,
      kind: "assignment",
      role: "questions",
      stem: "Individual_Assignment",
      evidence: "The individual assignment heading matches the issued label.",
    };
  if (
    pathWeek &&
    pathWeek === printedWeek &&
    /(?:^|[^a-z])(?:ppt|lecture slides?)(?:$|[^a-z])/iu.test(label) &&
    !protect.test(`${labelText} ${header}`)
  ) {
    const match = units.filter((u) => u.unit === `Week ${pathWeek}`);
    const part = /\bpart\s*(\d{1,2})\b/iu.exec(labelText)?.[1];
    if (match.length === 1)
      return {
        ...result,
        stem:
          "Lecture_" +
          pathWeek +
          (part ? `_Part_${part.padStart(2, "0")}` : ""),
        units: [`Week ${pathWeek}`],
        evidence:
          "Printed Week " +
          pathWeek +
          " matches the lecture folder and Source Map.",
      };
  }
  if (
    !issued &&
    pathWeek &&
    /tutorial (?:activity|reading materials)/iu.test(name) &&
    !protect.test(`${labelText} ${header}`)
  ) {
    const match = units.filter((u) => u.unit === `Week ${pathWeek}`);
    const blocks = [...new Set(match[0]?.related?.map(number).filter(Boolean))];
    const group = printed ?? (blocks.length === 1 ? blocks[0] : undefined);
    if (
      group &&
      match.length === 1 &&
      (!blocks.length || blocks.includes(group))
    )
      return {
        ...result,
        kind: "tutorial",
        role: /reading materials/iu.test(name) ? "resource" : "questions",
        stem: `Tutorial_${group}_${title(label)}`,
        block: `Tutorial ${group}`,
        units: [`Week ${pathWeek}`],
        evidence:
          "Tutorial " +
          group +
          " from the printed heading or the unique mapped block for Week " +
          pathWeek +
          ".",
      };
  }
  if (
    issued &&
    printed === issued &&
    /\bquestions (?:from|for)\b/iu.test(header) &&
    !protect.test(`${labelText} ${body}`) &&
    !/part|revis|correct|supplement/iu.test(label)
  ) {
    const mapped = units.filter((u) =>
      u.related?.some((block) => number(block) === issued),
    );
    if (mapped.length)
      return {
        ...result,
        kind: "tutorial",
        role: "questions",
        stem: `Tutorial_${issued}_Questions`,
        block: `Tutorial ${issued}`,
        units: mapped.map((u) => u.unit),
        evidence:
          "Printed Tutorial " +
          issued +
          " questions agree with the mapped block.",
      };
  }
  const assessment = /\b(?:AY)?(20\d{2})[-/]\d{2,4},?\s+Semester 1\b/iu.exec(
    header,
  );
  if (
    assessment &&
    /midterm exam solution key/iu.test(labelText) &&
    /midterm exam solution key/iu.test(header)
  ) {
    const block = `Midterm ${assessment[1]}`;
    const mapped = units.filter((u) => u.related?.includes(block));
    if (mapped.length)
      return {
        ...result,
        kind: "midterm",
        role: "solutions",
        stem: `${block.replace(" ", "_")}_Solutions`,
        block,
        units: mapped.map((u) => u.unit),
        evidence: `Issued midterm solution key matches ${block}.`,
      };
  }
}
