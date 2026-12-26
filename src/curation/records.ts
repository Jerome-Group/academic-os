import { basename, dirname } from "node:path";
import { z } from "zod";
import { deriveContextualStructure } from "../conformance/contextual-structure.js";
import { isCuratedFileName } from "../conformance/curated-filename.js";
import { isDirectoryName } from "../conformance/value-shape.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { edition, editionKey } from "../imports/records.js";

export function components(path: string) {
  const parts = path.split("/");
  if (
    !parts.every(
      (p) =>
        isDirectoryName(p) &&
        !p.startsWith(".") &&
        !p.includes("\0") &&
        p !== "build",
    )
  )
    throw new Error("Use an ordinary relative academic path.");
  return parts;
}

export function allowedHomes(definition: string) {
  const { paths, tutorialLayout } = deriveContextualStructure(definition);
  return [
    artifactHomes.lecture,
    artifactHomes["personal-note"],
    artifactHomes.midterm,
    artifactHomes.final,
    "90 Resources/00 Unclassified",
    ...(tutorialLayout === "flat" ? [artifactHomes.tutorial] : []),
    ...paths.filter(
      (p) => p !== artifactHomes.project && p !== artifactHomes.lab,
    ),
  ];
}

export function checkDestination(
  path: string,
  code: string,
  definition: string,
) {
  components(path);
  const home = dirname(path);
  if (
    !isCuratedFileName(basename(path), code) ||
    !allowedHomes(definition).some(
      (d) =>
        home === d ||
        (home.startsWith(`${d}/`) &&
          !d.startsWith("30 Assessments/") &&
          !d.startsWith("20 Tutorials")),
    )
  )
    throw new Error(
      "Use a curated filename in an approved existing Module folder.",
    );
}

const hex = z.string().regex(/^[a-f0-9]{64}$/u);
const text = z.string().trim().min(1).max(1600);
export const placement = z
  .strictObject({
    destination: text,
    section: z.enum([
      "lectures",
      "supplementary_materials",
      "practice_tests",
      "past_papers",
      "tutorials",
      "historical_reference",
    ]),
    units: z.array(text).max(80),
    role: z.enum([
      "questions",
      "solutions",
      "hints",
      "annotated",
      "lecture",
      "notes",
      "data",
      "code",
      "resource",
    ]),
    block: z
      .string()
      .trim()
      .max(120)
      .refine((s) => !/[\\/\p{C}]/u.test(s)),
    locator: text,
  })
  .refine((p) => p.section !== "tutorials" || !!p.block)
  .refine(
    (p) =>
      !["solutions", "hints"].includes(p.role) || p.section === "tutorials",
  );
export type Placement = z.infer<typeof placement>;

export function isUnmappedAssessment({
  destination,
  role,
}: Pick<Placement, "destination" | "role">) {
  const home = dirname(destination);
  return (
    role === "questions" &&
    [
      artifactHomes.quiz,
      artifactHomes.test,
      artifactHomes.midterm,
      artifactHomes.final,
      artifactHomes.assignment,
    ].some((assessmentHome) => home === assessmentHome)
  );
}

export const resolution = z
  .strictObject({
    edition: hex,
    archive: z
      .strictObject({ siteId: hex, sourceIdentity: hex, receipt: hex })
      .optional(),
    evidence: text,
    decision: z.enum(["source-only", "notice", "curated"]),
    placement: placement.optional(),
  })
  .refine((r) => (r.decision === "curated") === !!r.placement);
export type Resolution = z.infer<typeof resolution>;
export const record = z
  .strictObject({
    schema_version: z.literal(4),
    siteId: hex,
    attempt: z.uuidv4().nullable(),
    sourceIdentity: hex,
    version: hex,
    kind: z.enum(["attachment", "announcement", "page"]),
    relativePath: edition.shape.relativePath,
    sha256: hex,
    timestamp: z.iso.datetime(),
    pageSha256: hex.optional(),
    ...resolution.shape,
  })
  .refine((r) =>
    r.archive
      ? r.attempt === null &&
        r.siteId === r.archive.siteId &&
        r.sourceIdentity === r.archive.sourceIdentity &&
        r.kind === "attachment"
      : r.attempt !== null,
  )
  .refine(
    (r) =>
      editionKey(r.siteId, r) === r.edition &&
      (r.kind !== "attachment" || r.version === r.sha256),
  )
  .refine(
    (r) =>
      (r.decision === "curated") === !!r.placement &&
      !!r.pageSha256 === (r.kind !== "attachment" && !!r.placement),
  );
export type RecordRow = z.infer<typeof record>;
