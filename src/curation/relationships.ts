import {
  readSourceMap,
  type SourceMapDocument,
} from "../conformance/source-map.js";
import { isUnmappedAssessment, type Placement } from "./records.js";

export type StudyMap = SourceMapDocument;
export function studyMap(text: string): StudyMap {
  const checked = readSourceMap(text);
  if (checked.kind !== "valid") throw new Error(checked.finding.evidence);
  return checked.document;
}

export function unrelate(
  map: StudyMap,
  p: Placement,
  owners: ReadonlyMap<string, Placement>,
  edition: string,
) {
  const { destination: file, section, role, block, locator } = p;
  const units = new Set(p.units);
  for (const [id, other] of owners) {
    if (
      id === edition ||
      other.destination !== file ||
      other.section !== section ||
      (section === "tutorials" && other.block !== block)
    )
      continue;
    for (const unit of other.units) units.delete(unit);
  }
  const managed = (s: {
    file: string;
    role: string;
    locator: string;
    missing?: string[];
  }) =>
    s.file === file && s.role === role && s.locator === locator && !s.missing;
  if (section !== "tutorials") {
    for (const { unit, source } of map.units) {
      const files = source[section];
      if (units.has(unit) && files?.includes(file))
        source[section] = files.filter((entry) => entry !== file);
    }
    return;
  }
  const shared = map.exercise_sets?.find((s) => s.block === block);
  if (shared?.units.every((u) => units.has(u))) {
    const remaining = shared.sources.filter((s) => !managed(s));
    if (remaining.length) shared.sources = remaining;
    else if (map.exercise_sets)
      map.exercise_sets = map.exercise_sets.filter((s) => s !== shared);
  }
  for (const { unit, source } of map.units) {
    if (!units.has(unit)) continue;
    source.tutorials = source.tutorials.filter((entry) => {
      if (typeof entry === "string" || entry.block !== block) return true;
      entry.sources = entry.sources.filter((s) => !managed(s));
      return entry.sources.length > 0;
    });
  }
}

export function relate(map: StudyMap, p: Placement) {
  const { destination: file, role, locator, units, section, block } = p;
  if (units.length === 0 && isUnmappedAssessment(p)) return false;
  const courseMaterials = "Course materials";
  if (
    !units.length ||
    units.some(
      (name) =>
        name !== courseMaterials && !map.units.some((u) => u.unit === name),
    )
  )
    throw new Error(
      "Confirm which current Source Map units teach this material.",
    );
  const shared =
    section === "tutorials"
      ? map.exercise_sets?.find((s) => s.block === block)
      : undefined;
  if (shared?.units.some((name) => !units.includes(name)))
    throw new Error(
      `Exercise set ${block} spans additional units. Confirm scope.`,
    );

  let changed = false;
  if (
    units.includes(courseMaterials) &&
    !map.units.some((u) => u.unit === courseMaterials)
  ) {
    changed = true;
    map.units.push({
      unit: courseMaterials,
      source: {
        topics: [courseMaterials],
        lectures: [],
        textbook: [],
        tutorials: [],
      },
    });
  }
  if (shared) {
    for (const u of units) {
      if (shared.units.includes(u)) continue;
      shared.units.push(u);
      changed = true;
    }
    const source = shared.sources.find((s) => s.file === file);
    if (!source) {
      shared.sources.push({ file, role, locator });
      changed = true;
    } else if (source.role !== role) {
      source.role = role;
      changed = true;
    }
  }
  for (const { unit, source } of map.units) {
    if (!units.includes(unit)) continue;
    if (section !== "tutorials") {
      source[section] ??= [];
      const files = source[section];
      if (!files.includes(file)) {
        files.push(file);
        changed = true;
      }
      continue;
    }
    if (source.tutorials.includes(file)) {
      source.tutorials = source.tutorials.filter((entry) => entry !== file);
      changed = true;
    }
    for (const key of [
      "lectures",
      "supplementary_materials",
      "practice_tests",
      "past_papers",
      "historical_reference",
    ] as const) {
      const list = source[key];
      if (list?.includes(file)) {
        source[key] = list.filter((item) => item !== file);
        changed = true;
      }
    }
    if (shared) continue;
    const existing = source.tutorials.find(
      (e) => typeof e !== "string" && e.block === block,
    );
    if (!existing || typeof existing === "string") {
      changed = true;
      source.tutorials.push({
        block,
        exercises: block,
        sources: [{ file, role, locator }],
      });
    } else {
      const item = existing.sources.find((s) => s.file === file);
      if (!item) {
        existing.sources.push({ file, role, locator });
        changed = true;
      } else if (item.role !== role) {
        item.role = role;
        changed = true;
      }
    }
  }
  return changed;
}
