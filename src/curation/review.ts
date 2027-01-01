import { basename, dirname, extname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { artifactHomes } from "../contract/artifact-homes.js";
import type { VerifiedSite } from "../imports/observe.js";
import { type Edition, editionKey } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { optionalLstat } from "../mounted/seed-file.js";
import type { Answer, Packet } from "./classify.js";
import {
  existingCopy,
  issuedNumber,
  number,
  part,
  relatedUnits,
  tutorialScope,
} from "./companion.js";
import { evidence } from "./evidence.js";
import { issuedRule } from "./issued.js";
import { correctionCandidate, type FilingReader } from "./reader.js";
import {
  allowedHomes,
  isUnmappedAssessment,
  type RecordRow,
  type Resolution,
  resolution,
} from "./records.js";
import type { StudyMap } from "./relationships.js";
import { resourceCategory } from "./resource-categories.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

type Item = Packet["items"][number];
const protect = /hint|answer|key\b|solution|[_-]sol\b|worked/iu;

export function rule(
  item: Item,
  units: Packet["units"],
  code: string,
): Answer | undefined {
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
  const direct = issuedRule(item, units, code);
  if (direct) return direct;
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
  plannedResourceHome?: string,
): Promise<Resolution> {
  const { id: edition, evidence } = a;
  if (a.kind === "keep")
    throw new Error("A new edition requires a filing decision.");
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
  if (a.resourceHome && kind !== "resource")
    throw new Error("Only a resource can select a Resources folder.");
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
  const group = issued ?? number(item.body.slice(0, 190)) ?? number(block);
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
  if (kind === "tutorial" && group) {
    const predicted = number(stem.replaceAll("_", " "));
    if ([predicted, number(block)].some((n) => n && n !== group))
      throw new Error(
        "Tutorial number conflicts with the issued item. Confirm the printed number.",
      );
    const scope = tutorialScope(group, item, relatedUnits(map));
    block = scope.block;
    if (scope.units.length) units = scope.units;
    if (
      issued &&
      ["questions", "hints", "solutions"].includes(role) &&
      !/\b(?:part|version|revised|correction|supplement)\b/iu.test(label)
    ) {
      stem =
        block.replaceAll(" ", "_") +
        "_" +
        role[0]?.toUpperCase() +
        role.slice(1);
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
  if (kind === "tutorial" && !homes.includes(home)) {
    const folders = homes.filter(
      (p) => p.startsWith(`${home}/`) && group && number(p) === group,
    );
    const exact = folders.find((p) => basename(p) === block);
    const generic = folders.filter((p) =>
      /^Tutorial +\d+$/iu.test(basename(p)),
    );
    const target = exact ?? (generic.length === 1 ? generic[0] : undefined);
    if (!target)
      throw new Error(
        "Confirm the issued tutorial group in the Module Definition.",
      );
    home = target;
  }
  if (kind === "project") {
    home += "/10 Briefs";
    if (role === "questions") role = "resource";
  }
  if (kind === "resource") {
    home =
      plannedResourceHome || a.resourceHome || "90 Resources/00 Unclassified";
    if (
      !home.startsWith(`${artifactHomes.resource}/`) ||
      (!plannedResourceHome && !homes.includes(home))
    )
      throw new Error("Choose a Resources folder approved for this Module.");
  }
  if (kind === "lab") home += `/${role === "data" ? "40 Data" : "10 Briefs"}`;
  const exercised =
    kind === "tutorial" ||
    kind === "lab" ||
    role === "hints" ||
    role === "solutions" ||
    role === "questions";
  const section = exercised
    ? "tutorials"
    : role === "data" ||
        role === "code" ||
        kind === "resource" ||
        kind === "project"
      ? "supplementary_materials"
      : kind === "lecture"
        ? "lectures"
        : "practice_tests";
  const base = join(home, `${code}_${stem}`);
  const tracked = item.currentPlacement?.destination;
  const existing =
    tracked && dirname(tracked) === home
      ? undefined
      : await existingCopy(root, home, code, entry);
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
  if (
    !existing &&
    destination !== item.currentPlacement?.destination &&
    (await optionalLstat(join(root, destination)))
  ) {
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
  const precedents = new Map<string, NonNullable<Item["precedents"]>[number]>();
  for (const row of prior.values()) {
    if (row.kind === "attachment" && row.placement) {
      const copies = attachments.get(row.sha256);
      if (copies) copies.push(row);
      else attachments.set(row.sha256, [row]);
      precedents.set(row.placement.destination, {
        name: basename(unnumberedSourcePath(row.relativePath)),
        destination: row.placement.destination,
      });
    }
    if (row.siteId !== siteId) continue;
    const priorChoices = history.get(row.sourceIdentity) ?? [];
    priorChoices.push(row.placement?.destination ?? row.decision);
    if (priorChoices.length > 3) priorChoices.shift();
    history.set(row.sourceIdentity, priorChoices);
  }
  return {
    attachments,
    history,
    precedents: [...precedents.values()].reverse(),
  };
}

export function sameDecision(a: Resolution, b: Resolution): boolean {
  return (
    a.decision === b.decision &&
    isDeepStrictEqual(a.placement, b.placement) &&
    (!b.archive || isDeepStrictEqual(a.archive, b.archive))
  );
}

export function selectedDecision(
  existing: RecordRow | undefined,
  override: Resolution | undefined,
) {
  if (!override) return existing;
  if (!existing) return override.replaces ? undefined : override;
  if (
    override.archive &&
    !isDeepStrictEqual(existing.archive, override.archive)
  )
    return existing;
  if (!existing.placement && override.placement && !override.replaces)
    return override;
  if (
    existing.kind === "attachment" &&
    !existing.local &&
    existing.placement &&
    override.placement &&
    override.replaces === existing.placement.destination
  )
    return override;
  return existing;
}

const unclassified = `${artifactHomes.resource}/00 Unclassified/`;
const categorized = (path: string) => !path.startsWith(unclassified);
export const reorganizationCandidate = (row: RecordRow) =>
  row.kind === "attachment" &&
  !row.local &&
  row.placement?.destination.startsWith(unclassified) &&
  !/\.(?:png|jpe?g)$/iu.test(row.relativePath);

export async function review(
  site: VerifiedSite,
  map: StudyMap,
  definition: string,
  prior: Map<string, RecordRow>,
  overrides: Map<string, Resolution>,
  directory: string,
  reader: FilingReader,
  guidance: Map<string, string>,
  proposedCategories: Map<string, string>,
  scheduled?: {
    audits: Map<string, "daily" | "weekly">;
    correctionDue: (id: string) => Promise<string | undefined>;
    verifyReorganization: (entry: Edition, row: RecordRow) => Promise<boolean>;
  },
) {
  const { route, entries } = site;
  const { course, root } = route;
  const code = basename(root);
  const units = relatedUnits(map);
  const choices = new Map<string, Resolution>();
  const pending: { edition: string; path: string; reason: string }[] = [];
  const inspected = new Set<string>();
  const needs: Item[] = [];
  const reconsider: Item[] = [];
  const completed = new Set<string>();
  const resourceHomes = allowedHomes(definition).filter((home) =>
    home.startsWith(`${artifactHomes.resource}/`),
  );
  const offset = reader.attempts.length;
  const material = new Map<string, Edition>();
  let retained: ReturnType<typeof retainedEditions> | undefined;
  function defer(id: string, error: unknown) {
    if (
      !scheduled &&
      !guidance.has(id) &&
      reconsider.some((item) => item.id === id)
    )
      return;
    pending.push({
      edition: id,
      path: material.get(id)?.relativePath ?? id,
      reason: reason(error),
    });
  }
  async function accept(answer: Answer, item: Item) {
    const entry = material.get(item.id);
    if (
      item.ownerGuidance &&
      (answer.kind === "keep" ||
        (prior.has(item.id) && ["source-only", "notice"].includes(answer.kind)))
    )
      return "No placement change proposed. Review the saved guidance.";
    if (item.ownerGuidance) completed.add(item.id);
    if (item.currentPlacement) {
      completed.add(item.id);
      if (answer.kind === "keep" && !answer.missing) return;
    }
    if (entry)
      try {
        if (
          answer.newResourceCategory &&
          (answer.resourceHome ||
            answer.kind !== "resource" ||
            answer.role !== "resource" ||
            item.kind !== "attachment")
        )
          throw new Error(
            "Propose one new Resources category for a resource attachment.",
          );
        const category = answer.newResourceCategory
          ? resourceCategory(
              answer.newResourceCategory,
              definition,
              proposedCategories.values(),
            )
          : undefined;
        const choice = await translate(
          answer,
          item,
          entry,
          code,
          root,
          definition,
          map,
          category?.home,
        );
        const from = prior.get(item.id)?.placement?.destination;
        if (from) {
          const to = choice.placement?.destination;
          if (!to || to === from)
            return item.ownerGuidance
              ? "No placement change proposed. Review the saved guidance."
              : undefined;
          if (
            to.startsWith(unclassified) &&
            (!item.currentPlacement || categorized(from))
          )
            return item.ownerGuidance
              ? "Choose a specific Resources category."
              : undefined;
          choice.replaces = from;
        }
        choices.set(item.id, choice);
        if (category?.addition)
          proposedCategories.set(item.id, category.addition);
      } catch (error) {
        return reason(error);
      }
  }
  for (const entry of entries) {
    const id = editionKey(course.siteId, entry);
    material.set(id, entry);
    const existing = prior.get(id);
    const override = overrides.get(id);
    if (
      override?.archive &&
      (!existing || !isDeepStrictEqual(existing.archive, override.archive))
    ) {
      defer(
        id,
        new Error(
          "The reviewed archive does not match an existing decision for this listed edition.",
        ),
      );
      if (existing) choices.set(id, existing);
      continue;
    }
    const selected = selectedDecision(existing, override);
    if (selected) choices.set(id, selected);
    let revisit =
      !override &&
      !!existing &&
      (scheduled
        ? scheduled.audits.has(id) || guidance.has(id)
        : reorganizationCandidate(existing) || guidance.has(id));
    if (revisit && existing?.placement && scheduled) {
      try {
        revisit = await scheduled.verifyReorganization(entry, existing);
      } catch (error) {
        defer(id, error);
        revisit = false;
      }
    }
    if ((existing || override) && !revisit) {
      if (!selected)
        defer(id, new Error("Check the previous placement before refiling."));
      continue;
    }
    retained ??= retainedEditions(prior, course.siteId);
    const exact = retained.attachments.get(entry.sha256) ?? [];
    if (
      !revisit &&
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
      const history = [...(retained.history.get(entry.sourceIdentity) ?? [])];
      const item = await evidence(
        course.destination,
        directory,
        entry,
        id,
        entries,
        history,
        revisit
          ? retained.precedents.filter(({ destination }) =>
              categorized(destination),
            )
          : retained.precedents,
      );
      if (
        !protect.test(basename(item.name)) &&
        !protect.test(item.body.slice(0, 175))
      )
        inspected.add(id);
      const preference = guidance.get(id);
      if (preference) {
        if (!inspected.has(id))
          throw new Error("Review protected material privately.");
        item.ownerGuidance = preference;
      }
      const direct =
        revisit || preference ? undefined : rule(item, units, code);
      if (revisit || preference) {
        const placement = existing?.placement;
        if ((scheduled || preference) && placement) {
          const { destination, role, section } = placement;
          item.currentPlacement = { destination, role, section };
        }
        reconsider.push(item);
      } else if (
        direct &&
        (direct.kind === "hold" || !scheduled || !correctionCandidate(item))
      ) {
        const issue = await accept(direct, item);
        if (issue) defer(id, new Error(issue));
      } else needs.push(item);
    } catch (error) {
      if (!revisit || scheduled || guidance.has(id)) defer(id, error);
    }
  }
  await reader.read(
    {
      course: code,
      siteRole: route.destination,
      resourceHomes,
      units,
      items: needs,
    },
    definition,
    accept,
    defer,
    scheduled,
  );
  for (const audit of ["daily", "weekly"] as const)
    await reader.read(
      {
        course: code,
        siteRole: route.destination,
        resourceHomes,
        units,
        items: reconsider.filter(
          (item) => (scheduled?.audits.get(item.id) ?? "weekly") === audit,
        ),
      },
      JSON.stringify(allowedHomes(definition)),
      accept,
      defer,
      { reconsider: true, ...(scheduled ? { audit } : {}) },
    );
  return {
    choices,
    inspected,
    completed,
    proposedCategories,
    pending,
    runs: reader.attempts.slice(offset),
  };
}
