import type { ValidatedDefinition } from "../conformance/validate-definition.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

export type AssessmentFact = {
  component: string;
  weight?: string;
  date?: string;
  revised?: boolean;
  tentative?: boolean;
};
export type CourseFacts = {
  assessments: AssessmentFact[];
  topic?: { number: number; title: string };
};
export type CourseSource = CourseFacts & {
  link: string;
  sha256: string;
  file: string;
};

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function dates(text: string, definition: ValidatedDefinition) {
  const found = new Set<string>();
  const year =
    Number(definition.academicYear.slice(0, 4)) + definition.semester - 1;
  for (const m of text.matchAll(
    /\b(?:(20\d\d)-(\d\d)-(\d\d)|(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[, ]+\s*(20\d\d))\b/giu,
  )) {
    if (Number(m[1] ?? m[6]) !== year) continue;
    const month = m[2]
      ? Number(m[2])
      : months.indexOf((m[5] ?? "").slice(0, 3).toLowerCase()) + 1;
    const day = Number(m[3] ?? m[4]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day &&
      (definition.semester === 1 ? month >= 7 : month <= 6)
    )
      found.add(date.toISOString().slice(0, 10));
  }
  return [...found];
}

const componentName =
  /^(?:weekly quizzes|class participation|reflection exercises|group project work\s*\(I{1,2}\)|(?:group |individual )?project(?: proposal| showcase)?|(?:end[ -]of[ -]term |weekly |in[ -]class )?quiz(?:zes)?(?: \d{1,2})?|(?:individual |group )?assignment(?: \d{1,2})?|(?:mid[ -]?term|class) test(?: \d{1,2})?|tests?(?: \d{1,2})?|mid[ -]?term(?: exam(?:ination)?)?|final(?: exam(?:ination)?)?|lab(?:oratory)?(?: assignment| report|s)?(?: \d{1,2})?|presentations?|homework|continuous assessment)(?=$|[\s:|,-])/iu;

export function componentKey(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[- ]+/gu, " ").trim();
}

export function courseFacts(
  file: string,
  raw: string,
  definition: ValidatedDefinition,
  issued: boolean,
): CourseFacts {
  const text = raw
    .normalize("NFKC")
    .replaceAll("–", "-")
    .replace(/[*#]/gu, "")
    .trim();
  const head = text.slice(0, 400);
  const facts: CourseFacts = { assessments: [] };
  const codes = [...head.matchAll(/\b[A-Z]{2,4}\d{4}[A-Z]?\b/gu)]
    .map((m) => m[0])
    .filter((s) => !s.startsWith("AY"));
  if (
    codes.some((c) => c !== definition.code) ||
    (!issued && !codes.includes(definition.code))
  )
    return facts;
  const ay = /\bAY\s*(20\d\d)\s*[-/]\s*(\d{2,4})\b/iu.exec(head);
  const term = /\bsem(?:ester)?\s*([12])\b/iu.exec(head)?.[1];
  if (
    (ay &&
      (Number(ay[1]) !== Number(definition.academicYear.slice(0, 4)) ||
        Number(ay[2]) % 100 !== Number(definition.academicYear.slice(-2)))) ||
    (term && Number(term) !== definition.semester)
  )
    return facts;
  if (!issued && (!ay || !term)) return facts;
  const topic =
    /(?:^|[ /_])Topic[ _-]+0*(\d{1,2})[ .:_-]+([a-z][a-z _-]{1,85})(?=\/|\.[a-z0-9]+$)/iu.exec(
      unnumberedSourcePath(file),
    );
  if (topic?.[2]) {
    const title = topic[2].replaceAll("_", " ").trim();
    const normalized = (s: string) => s.toLowerCase().replace(/\s+/gu, " ");
    if (Number(topic[1]) > 0 && normalized(head).includes(normalized(title)))
      facts.topic = { number: Number(topic[1]), title };
    return facts;
  }
  const lines = text
    .split(/\r?\n/u)
    .map((l) => l.replace(/^[\s|]+/u, "").trim());
  const tentative = /\btentative\b/iu.test(head);
  for (const [i, line] of lines.entries()) {
    const component = componentName.exec(line)?.[0];
    if (!component) continue;
    const rest = line.slice(component.length).trim();
    if (
      /^(?::\s*)?(?:revised date|new date|rescheduled|extended to|postponed to)\b/iu.test(
        rest,
      )
    ) {
      const [date, ...others] = dates(rest, definition);
      const corroboration =
        /(?:rescheduled|postponed|extended|moved) (?:to|until) ([^.\n]{5,80})/iu.exec(
          text,
        )?.[1];
      if (
        date &&
        !others.length &&
        corroboration &&
        dates(corroboration, definition).join() === date
      )
        facts.assessments.push({ component, date, revised: true });
      continue;
    }
    if (
      !/\b(?:weight(?:age)?|assessment(?:s| plan| components)?|grading|course outline|evaluation)\b/iu.test(
        text.slice(0, 1800),
      )
    )
      continue;
    const weights = [
      ...rest.matchAll(/(?:^|[\s|:])(\d{1,3}(?:\.\d{1,2})?)\s*%/gu),
    ];
    const value = weights[0]?.[1];
    if (weights.length !== 1 || !value || Number(value) > 100 || !Number(value))
      continue;
    const prefix = rest.slice(0, weights[0]?.index).trim();
    if (
      prefix &&
      !/^[:|-]$/u.test(prefix) &&
      !/^(?:reflection exercises|group project work)/iu.test(component)
    )
      continue;
    const column = line.split(/ {3,}/u).at(-1);
    const following = lines[i + 1] ?? "";
    const offset = column ? line.lastIndexOf(column) : -1;
    const wrap =
      offset > 0 &&
      /\bTW\s+\d+\s+end$/iu.test(line) &&
      /\bdue dates\b/iu.test(head) &&
      !componentName.test(following) &&
      following.slice(0, offset).endsWith("   ") &&
      /^\((?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\)\s*-\s*\d/iu.test(
        following.slice(offset),
      );
    const row = wrap ? `${line} ${following.slice(offset)}` : line;
    const parsed =
      /\b(?:consultation|practice|revision session|example|mock|previous|cancelled)\b/iu.test(
        row,
      )
        ? []
        : dates(row, definition);
    facts.assessments.push({
      component,
      weight: `${value}%`,
      ...(parsed.length === 1 && parsed[0]
        ? { date: parsed[0], tentative }
        : {}),
    });
  }
  return facts;
}

export function assess(sources: CourseSource[], gaps: string[]) {
  const groups = new Map<string, (AssessmentFact & { link: string })[]>();
  for (const s of sources)
    for (const a of s.assessments) {
      const key = componentKey(a.component);
      const group = groups.get(key) ?? [];
      group.push({ ...a, link: s.link });
      groups.set(key, group);
    }
  return Array.from(groups, ([key, items]) => {
    const component = items[0]?.component ?? key;
    const weights = [...new Set(items.map((i) => i.weight).filter(Boolean))];
    const revised = items.some((i) => i.revised);
    const current = items.filter((i) => i.date && (!revised || i.revised));
    const values = [...new Set(current.map((i) => i.date))];
    const conflict = weights.length > 1 || values.length > 1;
    if (conflict)
      gaps.push(
        `${component} has conflicting evidence. Check the cited sources.`,
      );
    const date = values.length === 1 ? values[0] : undefined;
    return {
      key,
      component,
      conflict,
      weight: weights.length === 1 ? weights[0] : "unknown",
      timing: date
        ? date +
          (revised
            ? " (revised)"
            : current.some((i) => i.tentative)
              ? " (tentative)"
              : "")
        : "unknown",
      links: [...new Set(items.map((i) => i.link))],
    };
  });
}
