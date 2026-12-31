import { z } from "zod";
import { validatePersonalDefinition } from "../conformance/validate-definition.js";
import { isRecord } from "../conformance/value-shape.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { readModuleRecord } from "../controls/strict-json.js";
import { allowedHomes } from "./records.js";

const prefix = `${artifactHomes.resource}/`;
const title =
  /^(?:\p{Lu}[\p{L}\p{N}]*)(?: (?:\p{Lu}[\p{L}\p{N}]*|and|for|from|in|of|on|the|to)){0,6}$/u;
const generic =
  /^(?:Unclassified|Miscellaneous|Resources|General|Other|Attachments)(?: Resources| Material| Materials| Files)?$/iu;
const categoryTitle = z
  .string()
  .max(64)
  .regex(title)
  .refine((name) => !generic.test(name));
const categoryName = z
  .string()
  .refine(
    (name) =>
      /^[0-9]{2} /u.test(name) &&
      !name.startsWith("00 ") &&
      categoryTitle.safeParse(name.slice(3)).success,
  );
export const resourceAddition = z.strictObject({
  name: categoryName,
  edition: z.string().regex(/^[a-f0-9]{64}$/u),
  checkedAt: z.iso.date(),
});
export type ResourceAddition = z.infer<typeof resourceAddition>;

const foldedTitle = (name: string) =>
  name
    .replace(/^\d+ +/u, "")
    .normalize("NFKC")
    .toLowerCase();

export function resourceCategory(
  suggestion: string,
  definition: string,
  proposedNames: Iterable<string>,
) {
  const label = categoryTitle.safeParse(suggestion);
  if (!label.success)
    throw new Error("Choose a specific Resources category in Title Case.");
  const declared = allowedHomes(definition)
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length));
  const candidates = [...new Set([...declared, ...proposedNames])];
  const matching = candidates.filter(
    (name) => foldedTitle(name) === foldedTitle(label.data),
  );
  if (matching.length > 1)
    throw new Error(
      "Choose one existing Resources category by its exact path.",
    );
  if (matching[0])
    return {
      home: prefix + matching[0],
      addition: declared.includes(matching[0]) ? undefined : matching[0],
    };
  const occupied = new Set(
    candidates.map((name) => Number(/^\d+/u.exec(name)?.[0])),
  );
  const counters = [
    ...Array.from({ length: 9 }, (_, i) => (i + 1) * 10),
    ...Array.from({ length: 99 }, (_, i) => i + 1),
  ];
  const counter = counters.find((number) => !occupied.has(number));
  if (counter === undefined)
    throw new Error("No Resources category number is available.");
  const name = `${String(counter).padStart(2, "0")} ${label.data}`;
  return { home: prefix + name, addition: name };
}

export function addResourceCategories(
  before: string,
  additions: readonly ResourceAddition[],
) {
  if (!additions.length) return before;
  const decoded = readModuleRecord(before);
  const definition = "value" in decoded ? decoded.value : undefined;
  if (
    !isRecord(definition) ||
    !isRecord(definition.structure) ||
    !Array.isArray(definition.structure.resource_categories) ||
    !isRecord(definition.evidence)
  )
    throw new Error(
      "Check the Module Definition before adding Resources categories.",
    );
  const categories = definition.structure.resource_categories;
  const occupied = new Set(
    categories.flatMap((row) =>
      isRecord(row) && typeof row.name === "string"
        ? [foldedTitle(row.name)]
        : [],
    ),
  );
  for (const { name, edition, checkedAt } of additions) {
    const evidence = `ntulearn-resource-${edition}`;
    const label = foldedTitle(name);
    const source = `NTULearn attachment edition ${edition}`;
    const prior = definition.evidence[evidence];
    if (
      occupied.has(label) ||
      (prior !== undefined && (!isRecord(prior) || prior.source !== source))
    )
      throw new Error("A Resources category or its evidence already exists.");
    occupied.add(label);
    if (prior === undefined)
      definition.evidence[evidence] = { source, checked_at: checkedAt };
    categories.push({ name, evidence: [evidence] });
  }
  const after = `${JSON.stringify(definition, null, 2)}\n`;
  if (
    validatePersonalDefinition(after).findings.some(
      (finding) => finding.status !== "pass",
    )
  )
    throw new Error(
      "The proposed Resources categories do not meet the Module Definition contract.",
    );
  return after;
}
