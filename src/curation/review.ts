import { basename, extname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { artifactHomes } from "../contract/artifact-homes.js";
import type { VerifiedSite } from "../imports/observe.js";
import { type Edition, editionKey } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { type Answer, classify, type Packet } from "./classify.js";
import {
  existingCopy,
  issuedNumber,
  number,
  part,
  relatedUnits,
} from "./companion.js";
import { evidence } from "./evidence.js";
import {
  allowedHomes,
  isUnmappedAssessment,
  type RecordRow,
  type Resolution,
  resolution,
} from "./records.js";
import type { StudyMap } from "./relationships.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

type Item = Packet["items"][number];
const protect = /hint|answer|key\b|solution|[_-]sol\b|worked/iu;

export function rule(item: Item, units: Packet["units"]): Answer | undefined {
  const { id, name, body } = item;
  if (item.kind === "instructor-topic") return;
  if (item.kind !== "attachment") {
    const text = body
      .replace(/^-? *#? */u, "")
      .replace(
        /- (Created|Modified): \S+|## (Content|External link|Description)\b/gu,
        "",
      )
      .replace(/\s+/gu, " ")
      .trim();
    const change =
      /\b(?:deadline|due date|postponed?|rescheduled?|cancelled|extended|extension|moved to|new venue|erratum|correction)\b/iu.exec(
        text,
      );
    const key =
      change ??
      /\b(?:changed?|corrections?|corrected|updated?|revis(?:e|ion|ed)|replace|erratum|amendment|extension|postponed?|instead|clarification|due|cancelled|deadline|submit|submission|uploaded|please|must|register|enrol|attempts?|note:|required|venue|room|meet|starts?)\b/iu.exec(
        text,
      );
    const meaningful =
      !!key ||
      item.kind === "announcement" ||
      (!/(?:this folder|content tile|video lectures?|ultraDocumentBody|accessed via|may be found|^\S+\.pdf|\[redacted\])/iu.test(
        text,
      ) &&
        text.length > 40);
    const start = Math.max(0, (key?.index ?? 0) - 80);
    return {
      id,
      kind: meaningful && text ? "notice" : "source-only",
      role: "notice",
      stem: "",
      units: [],
      block: "",
      evidence:
        meaningful && text
          ? text.slice(start, start + 510)
          : "Navigation or attachment wrapper. Original retained in the private collection.",
      missing: "",
    };
  }
  const title = basename(name);
  const issued = issuedNumber(name);
  const week = name.match(/(?:teaching )?week\s*(\d+)/iu)?.[1];
  const role = /hints?/iu.test(title)
    ? "hints"
    : /solution|_sol\b|answers?/iu.test(title)
      ? "solutions"
      : /question|_q\b/iu.test(title)
        ? "questions"
        : /\bnotes\b|notes_/iu.test(title)
          ? "notes"
          : /\.(?:csv|tsv)$/iu.test(title)
            ? "data"
            : null;
  if (
    !issued ||
    !role ||
    /annotated|\bTA\b|revis|correct|part\s*\d|ink or annotation/iu.test(
      `${title} ${body.slice(0, 48)}`,
    )
  )
    return;
  if (number(body) && number(body) !== issued) return;
  if (role === "questions" && protect.test(body.slice(0, 175))) return;
  const related = units.filter((u) =>
    u.related?.some((r) => number(r.replaceAll("_", " ")) === issued),
  );
  const linked = related.length
    ? related
    : units.filter(
        (u) =>
          week &&
          (u.weeks?.includes(Number(week)) ||
            new RegExp(`\\bWeek 0*${Number(week)}$`, "iu").test(u.unit)),
      );
  if (
    !linked.length ||
    (!related.length && (role === "notes" || role === "data"))
  )
    return;
  return {
    id,
    kind: "tutorial",
    role,
    units: linked.map((u) => u.unit),
    stem: `Tutorial_${issued}_${role[0]?.toUpperCase()}${role.slice(1)}`,
    block: `Tutorial ${issued}`,
    evidence: `Issued ${title}. ${role === "hints" ? (/\bsolutions?\b/iu.test(body) ? "Contains worked answers. " : "May include worked answers. ") : ""}${related.length ? "Mapped companion material." : `Explicit teaching week ${week}.`}`,
    missing: "",
  };
}

export async function translate(
  a: Answer,
  item: Item,
  entry: Edition,
  code: string,
  root: string,
  definition: string,
  map: StudyMap,
): Promise<Resolution> {
  const { id: edition, evidence } = a;
  if (a.kind === "hold" || a.missing)
    throw new Error(
      `${evidence} Need ${a.missing || "authoritative classification"}.`,
    );
  if (a.kind === "source-only" || a.kind === "notice") {
    if (entry.kind === "attachment" || item.kind === "instructor-topic")
      throw new Error(
        "Keep this item for review. Confirm its academic use or a source-only reason.",
      );
    return resolution.parse({ edition, evidence, decision: a.kind });
  }
  const extension = extname(entry.relativePath).toLowerCase();
  if (
    item.kind === "instructor-topic"
      ? extension !== ".md"
      : entry.kind !== "attachment" ||
        !/^\.(?:pdf|docx?|xlsx?|pptx?|r|py|ipynb|csv|tsv|txt|tex|zip|png|jpe?g)$/u.test(
          extension,
        )
  )
    throw new Error("Check the document format before filing.");
  let { role, kind, stem, block } = a;
  if (role === "notice")
    throw new Error("An announcement cannot classify an issued file.");
  const label = basename(item.name);
  if (
    (protect.test(label) ||
      (role === "questions" && protect.test(item.body.slice(0, 175)))) &&
    !["solutions", "hints"].includes(role)
  )
    throw new Error(
      "Possible worked material. Check the issued label before exposing it to the learner.",
    );
  const issued = issuedNumber(item.name);
  let units = [...new Set(a.units)];
  if (/hints?/iu.test(label)) role = "hints";
  if (issued && role === "data") {
    kind = "tutorial";
    const title = basename(label, extension)
      .split(/[^a-z0-9]+/iu)
      .filter(Boolean)
      .map((s) => s[0]?.toUpperCase() + s.slice(1))
      .join("_");
    stem = `Tutorial_${issued}_${title}`;
  }
  if (kind === "tutorial" && issued) {
    const predicted = number(stem.replaceAll("_", " "));
    if (predicted && predicted !== issued)
      throw new Error(
        "Tutorial number conflicts with the issued item. Confirm the printed number.",
      );
    block = `Tutorial ${issued}`;
    const companion = relatedUnits(map).filter((u) =>
      u.related.some((r) => number(r) === issued),
    );
    if (companion.length) units = companion.map((u) => u.unit);
    if (
      ["questions", "hints", "solutions"].includes(role) &&
      !/\b(?:part|version|revised|correction|supplement)\b/iu.test(label)
    ) {
      stem = `Tutorial_${issued}_${role[0]?.toUpperCase()}${role.slice(1)}`;
    }
  }
  const reviewPart = part(label);
  if (reviewPart && /review/iu.test(label)) {
    const shared =
      map.exercise_sets?.filter(
        (b) => /review/iu.test(b.block) && part(b.block) === reviewPart,
      ) ?? [];
    if (shared.length === 1 && shared[0]) {
      block = shared[0].block;
      units = shared[0].units;
      if (role === "hints") stem = `Review_Part_${reviewPart}_Hints`;
    }
  }
  const test = /\btest[\s_-]*(\d{1,2})[\s_-]+((?:19|20)\d{2})\b/iu.exec(label);
  if (
    kind === "test" &&
    test?.[1] &&
    test[2] &&
    ["hints", "solutions", "questions"].includes(role)
  ) {
    block = `Test ${test[1].padStart(2, "0")} ${test[2]}`;
    const scope =
      item.history?.filter((h) =>
        /\b(?:scope|topics covered|coverage)\b/iu.test(h),
      ) ?? [];
    if (scope.length === 1) {
      const taught =
        (scope[0] ?? "").split(/\b(?:not including|excluding|except)\b/iu)[0] ??
        "";
      const linked = map.units.filter(
        (u) =>
          /^(?:Handout|Chapter|Lecture|Week) \d+$/u.test(u.unit) &&
          new RegExp(`\\b${u.unit}\\b`, "iu").test(taught),
      );
      if (linked.length) units = linked.map((u) => u.unit);
    }
    stem = `${block.replaceAll(" ", "_")}_${role[0]?.toUpperCase()}${role.slice(1)}`;
  }

  if (role === "code" && /lecture/iu.test(label)) kind = "lecture";
  if (
    kind === "lecture" &&
    item.body.startsWith("PDF contains ink") &&
    ["lecture", "notes", "annotated"].includes(role)
  ) {
    role = "annotated";
    if (!/annotated/iu.test(stem)) stem += "_Annotated";
  }

  const homes = allowedHomes(definition);
  let home: string = artifactHomes[kind];
  if (kind === "tutorial" && !homes.includes(home))
    home =
      homes.find(
        (p) => p.startsWith(`${home}/`) && issued && number(p) === issued,
      ) ?? home;
  if (kind === "resource") home = "90 Resources/00 Unclassified";
  if (kind === "lab") home += `/${role === "data" ? "40 Data" : "10 Briefs"}`;
  const exercised =
    kind === "tutorial" ||
    kind === "lab" ||
    role === "hints" ||
    role === "solutions" ||
    role === "questions";
  const section = exercised
    ? "tutorials"
    : role === "data" || role === "code" || kind === "resource"
      ? "supplementary_materials"
      : kind === "lecture"
        ? "lectures"
        : "practice_tests";
  const base = join(home, `${code}_${stem}`);
  const existing = await existingCopy(root, home, code, entry);
  if (existing && /annotated/iu.test(basename(existing)) && role === "lecture")
    role = "annotated";
  if (
    existing &&
    protect.test(basename(existing)) &&
    !(role === "hints" || role === "solutions")
  )
    throw new Error(
      "Check the protected role on the matching copy before exposing it to the learner.",
    );
  let destination = existing ?? base + extension;
  if (!/^[A-Z][A-Za-z0-9_-]{0,160}$/u.test(stem))
    throw new Error("Confirm a safe, concise issued title.");
  if (!existing && (await optionalLstat(join(root, destination)))) {
    destination = `${base}_Edition${entry.sha256.slice(0, 10)}${extension}`;
  }
  const standalone =
    entry.kind === "attachment" &&
    role === "questions" &&
    /(?:^|[^a-z])(?:quiz|test|midterm|final|exam|examination|assignment)s?(?=$|[^a-z])/iu.test(
      label,
    ) &&
    isUnmappedAssessment({ destination, role });
  if (!units.length && !standalone && exercised && map.units.length > 1)
    throw new Error(
      "Keep the exercise private until its scope is confirmed. Identify the matching question set and teaching units.",
    );
  if (!units.length && !standalone)
    units =
      map.units.length === 1 && map.units[0]
        ? [map.units[0].unit]
        : ["Course materials"];
  return resolution.parse({
    edition,
    evidence,
    decision: "curated",
    placement: {
      destination,
      units,
      section,
      role,
      block: exercised ? block || stem.replaceAll("_", " ") : "",
      locator:
        role === "hints"
          ? /\bsolutions?\b/iu.test(item.body)
            ? "Issued hints with worked answers."
            : "Issued hints. May include worked solutions."
          : "Whole file",
    },
  });
}

function retainedEditions(prior: Map<string, RecordRow>, siteId: string) {
  const attachments = new Map<string, RecordRow[]>();
  const history = new Map<string, string[]>();
  for (const row of prior.values()) {
    if (row.kind === "attachment" && row.placement) {
      const copies = attachments.get(row.sha256);
      if (copies) copies.push(row);
      else attachments.set(row.sha256, [row]);
    }
    if (row.siteId !== siteId) continue;
    const priorChoices = history.get(row.sourceIdentity) ?? [];
    priorChoices.push(row.placement?.destination ?? row.decision);
    if (priorChoices.length > 3) priorChoices.shift();
    history.set(row.sourceIdentity, priorChoices);
  }
  return { attachments, history };
}

export function sameDecision(a: Resolution, b: Resolution): boolean {
  return (
    a.decision === b.decision &&
    isDeepStrictEqual(a.placement, b.placement) &&
    isDeepStrictEqual(a.archive, b.archive)
  );
}

export async function review(
  site: VerifiedSite,
  map: StudyMap,
  definition: string,
  prior: Map<string, RecordRow>,
  overrides: Map<string, Resolution>,
  directory: string,
  executable: string | undefined,
) {
  const { route, entries } = site;
  const { course, root } = route;
  const code = basename(root);
  const units = relatedUnits(map);
  const choices = new Map<string, Resolution>();
  const pending: { edition: string; path: string; reason: string }[] = [];
  const needs: Item[] = [];
  const runs: Omit<Awaited<ReturnType<typeof classify>>, "items">[] = [];
  const material = new Map<string, Edition>();
  let retained: ReturnType<typeof retainedEditions> | undefined;
  function defer(id: string, error: unknown) {
    pending.push({
      edition: id,
      path: material.get(id)?.relativePath ?? id,
      reason: reason(error),
    });
  }
  async function accept(answer: Answer, item: Item) {
    const entry = material.get(item.id);
    if (entry)
      try {
        choices.set(
          item.id,
          await translate(answer, item, entry, code, root, definition, map),
        );
      } catch (error) {
        defer(item.id, error);
      }
  }
  for (const entry of entries) {
    const id = editionKey(course.siteId, entry);
    material.set(id, entry);
    const existing = prior.get(id);
    const override = overrides.get(id);
    if (override?.archive && (!existing || !sameDecision(existing, override))) {
      defer(
        id,
        new Error(
          "The reviewed archive does not match an existing decision for this listed edition.",
        ),
      );
      if (existing) choices.set(id, existing);
      continue;
    }
    if (
      override &&
      (!existing || (!existing.placement && override.placement))
    ) {
      choices.set(id, override);
      continue;
    }
    if (existing) {
      choices.set(id, existing);
      continue;
    }
    retained ??= retainedEditions(prior, course.siteId);
    const exact = retained.attachments.get(entry.sha256) ?? [];
    if (
      entry.kind === "attachment" &&
      exact.length === 1 &&
      exact[0]?.placement &&
      unnumberedSourcePath(entry.relativePath) ===
        unnumberedSourcePath(exact[0].relativePath)
    ) {
      choices.set(id, {
        edition: id,
        decision: "curated",
        evidence: "Identical to a verified issued edition in this module.",
        placement: exact[0].placement,
      });
      continue;
    }
    if (
      entry.kind === "attachment" &&
      /\.(?:mp4|m4v|mov|webm)$/iu.test(entry.relativePath)
    ) {
      choices.set(id, {
        edition: id,
        decision: "source-only",
        evidence:
          "Video stays in the private collection. Check the recording manifest for a transcript.",
      });
      continue;
    }
    try {
      const history = retained.history.get(entry.sourceIdentity) ?? [];
      const item = await evidence(
        course.destination,
        directory,
        entry,
        id,
        entries,
        history,
      );
      const issued = issuedNumber(item.name);
      const printed = number(item.body.slice(0, 175));
      if (
        entry.kind === "attachment" &&
        issued &&
        printed &&
        issued !== printed &&
        exact.length
      ) {
        throw new Error(
          `The new label says Tutorial ${issued}, but the same bytes show Tutorial ${printed}. Keep the earlier link and confirm the printed number.`,
        );
      }
      const direct = rule(item, units);
      if (direct) await accept(direct, item);
      else needs.push(item);
    } catch (error) {
      defer(id, error);
    }
  }
  for (let start = 0; start < needs.length; start += 16) {
    const items = needs.slice(start, start + 16);
    try {
      if (!executable)
        throw new Error(
          "No filing reader configured. Inspect this item and supply its classification or configure codexPath.",
        );
      const { items: answers, ...run } = await classify(
        executable,
        directory,
        [{ units, items }],
        "gpt-6.3-astra",
        "high",
      );
      runs.push(run);
      for (const answer of answers) {
        const item = items.find((i) => i.id === answer.id);
        if (item) await accept(answer, item);
      }
    } catch (error) {
      for (const item of items) defer(item.id, error);
    }
  }
  return { choices, pending, runs };
}
