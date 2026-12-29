import { sha256 } from "../checksum.js";
import { deriveContextualStructure } from "../conformance/contextual-structure.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { validateProfile } from "../conformance/validate-profile.js";
import { assess, type CourseSource, componentKey } from "./profile-facts.js";
import { studyMap } from "./relationships.js";

export const fields = ["definition", "sourceMap", "profile"] as const;
export type Controls = Record<(typeof fields)[number], string>;
export type Managed = {
  teaching: string;
  assessment: string;
  links: string[];
};
export function identity(controls: Controls, code: string, semester: string) {
  const d = validateDefinition(controls.definition, code, semester);
  const problems = [
    ...d.findings,
    ...validateProfile(controls.profile, d.definition),
  ].filter((f) => f.status !== "pass");
  if (!d.definition || problems.length)
    throw new Error(
      "Check Profile and Definition. " +
        problems.map((f) => f.evidence).join(" "),
    );
  return d.definition;
}

const format = (o: unknown) => `${JSON.stringify(o, null, 2)}\n`;
function replaceOwned(profile: string, old: string, next: string) {
  if (!old || profile.split(old).length !== 2)
    throw new Error(
      "Issued details were edited. Reconcile the Profile before refreshing.",
    );
  return profile.replace(old, () => next);
}
function category(key: string) {
  if (/\bquizz?es?\b|\bquiz\b/u.test(key)) return "quizzes";
  if (/\btests?\b/u.test(key)) return "tests";
  if (/\blab(?:oratory)?s?\b/u.test(key)) return "labs";
  if (/\bproject\b/u.test(key)) return "projects";
  if (/\bassignment\b|\bhomework\b/u.test(key)) return "assignments";
  return;
}

export function profilePlan(
  before: Controls,
  previous: Managed | undefined,
  sources: CourseSource[],
  gaps: string[],
  date: string,
) {
  const after = { ...before };
  const newline = after.profile.includes("\r\n") ? "\r\n" : "\n";
  const topics = new Map<number, CourseSource>();
  for (const s of sources)
    if (s.topic) {
      const prior = topics.get(s.topic.number);
      if (prior && prior.topic?.title !== s.topic.title)
        throw new Error(
          "Conflicting topic titles. Keep the last Profile until the correct edition is confirmed.",
        );
      if (
        !prior ||
        (prior.link.startsWith("file:") && s.link.startsWith("../"))
      )
        topics.set(s.topic.number, s);
    }
  const sorted = [...topics].sort(([a], [b]) => a - b);
  const line = (i: number, s: CourseSource, link: string) =>
    `- [Topic ${i} · ${s.topic?.title}](${link})`;
  for (const link of previous?.links ?? []) {
    if (sources.some((s) => s.link === link)) continue;
    if (
      previous &&
      link.startsWith("file:") &&
      !previous.assessment.includes(link) &&
      sorted.some(
        ([i, s]) =>
          s.link.startsWith("../") &&
          previous.links.includes(s.link) &&
          previous.teaching.split(/\r?\n/u).includes(line(i, s, link)),
      )
    )
      continue;
    throw new Error(
      "A previous Profile source is missing or unavailable. Keep the last verified facts and check its edition.",
    );
  }
  const managed: Managed = {
    teaching: "",
    assessment: "",
    links: sources
      .filter(
        (s) =>
          !s.topic || s.assessments.length || topics.get(s.topic.number) === s,
      )
      .map((s) => s.link),
  };
  if (previous?.teaching && !sorted.length)
    throw new Error(
      "Published topics are missing. Check the revised course materials.",
    );
  if (sorted.length) {
    const lines = sorted.map(([i, s]) => line(i, s, s.link));
    managed.teaching = ["### Published topics", "", ...lines, "", ""].join(
      newline,
    );
    if (!previous?.teaching) {
      if (after.profile.includes("### Published topics"))
        throw new Error(
          "The Profile already has published topics. Preserve the edited section.",
        );
      after.profile = after.profile.replace(
        /^## Assessment Structure\r?$/mu,
        (h) => managed.teaching + h,
      );
    }
    const map = studyMap(before.sourceMap);
    const group = map.units.find((u) => u.unit === "Course materials");
    if (group) {
      const next = [...group.source.topics];
      for (const [, s] of sorted)
        if (
          s.topic &&
          group.source.lectures.includes(s.file) &&
          !next.includes(s.topic.title)
        )
          next.push(s.topic.title);
      if (next.length !== group.source.topics.length) {
        group.source.topics = next;
        after.sourceMap = format(map);
        studyMap(after.sourceMap);
      }
    }
  }
  if (previous?.teaching)
    after.profile = replaceOwned(
      after.profile,
      previous.teaching,
      managed.teaching,
    );
  const def = JSON.parse(before.definition);
  const rows: string[] = [];
  let changed = false;
  const table =
    /^## Assessment Structure\r?\n(?:(?!^## )[^\n]*\n)*?(\|[ ]*Component[ ]*\|[ ]*Weight[ ]*\|[ ]*Timing[ ]*\|[ ]*Evidence[ ]*\|[ \t]*\r?\n(?:\|[^\n]+\n)+)/mu.exec(
      after.profile,
    )?.[1];
  if (previous?.assessment && !table?.includes(previous.assessment))
    throw new Error(
      "The cited assessment rows were edited. Preserve the Profile.",
    );
  const manual = table?.replace(previous?.assessment || "", "") ?? "";
  const present = new Set(
    manual
      .split(/\r?\n/u)
      .slice(2)
      .map((l) => componentKey(l.split("|")[1] ?? "")),
  );
  const facts = assess(sources, gaps);
  const prior = previous?.assessment.split(/\r?\n/u).filter(Boolean) ?? [];
  if (
    prior.some(
      (row) =>
        !facts.some((f) => f.key === componentKey(row.split("|")[1] ?? "")),
    )
  )
    throw new Error(
      "A published assessment is missing. Check the revised assessment plan.",
    );
  if (
    facts.reduce(
      (sum, f) => sum + (Number.parseFloat(f.weight ?? "") || 0),
      0,
    ) > 100.0001
  )
    throw new Error(
      "Assessment weights conflict. Verify the plan before updating the Profile.",
    );
  for (const fact of facts) {
    if (!table || present.has(fact.key)) {
      gaps.push(
        "Keep the edited assessment table. Reconcile " +
          fact.component +
          " manually.",
      );
      continue;
    }
    const citations = fact.links
      .map((l, i) => `[Source ${i + 1}](${l})`)
      .join(" ");
    rows.push(
      "| " +
        fact.component +
        " | " +
        fact.weight +
        " | " +
        fact.timing +
        " | " +
        citations +
        (fact.conflict ? " (conflict)" : "") +
        " |",
    );
    const name = category(fact.key);
    if (!name || fact.conflict) continue;
    const owner =
      name === "labs" || name === "projects"
        ? def.structure
        : def.structure.assessments;
    if (owner[name]?.enabled !== false) continue;
    if (owner[name].evidence?.length) {
      gaps.push(`Check existing evidence before enabling ${name}.`);
      continue;
    }
    const key = `issued-${name}-${sha256(citations).slice(0, 16)}`;
    if (Object.hasOwn(def.evidence, key))
      throw new Error(
        "Existing Definition evidence disagrees with the disabled category.",
      );
    def.evidence[key] = {
      source: `${fact.component} ${citations}`,
      checked_at: date,
    };
    owner[name] = { ...owner[name], enabled: true, evidence: [key] };
    changed = true;
  }
  if (changed) {
    after.definition = format(def);
    after.profile = after.profile.replace(
      "Optional assessment, project, lab and resource folders are disabled pending evidence.",
      "See the [Module Definition](10%20Module%20Definition.json) for enabled workspaces.",
    );
  }
  if (rows.length && table) {
    managed.assessment = rows.join(newline) + newline;
    if (previous?.assessment)
      after.profile = replaceOwned(
        after.profile,
        previous.assessment,
        managed.assessment,
      );
    else {
      const initial = table.replace(
        /^\| unknown \| unknown \| unknown \| No confirmed assessment plan in the workspace \|\r?\n/mu,
        "",
      );
      after.profile = replaceOwned(
        after.profile,
        table,
        initial + managed.assessment,
      );
    }
  } else if (previous?.assessment)
    throw new Error(
      "The assessment table was edited or its source is missing. Preserve it.",
    );
  return { after, managed };
}

export function addedFolders(before: Controls, after: Controls) {
  const old = deriveContextualStructure(before.definition).paths;
  return deriveContextualStructure(after.definition).paths.filter(
    (p) => !old.includes(p),
  );
}

export function changes(before: Controls, after: Controls) {
  return fields
    .filter((key) => before[key] !== after[key])
    .map((key) => writtenControlPaths[key]);
}
