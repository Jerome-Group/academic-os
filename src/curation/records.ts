import { basename, dirname, extname } from "node:path";
import { z } from "zod";
import { sha256 as digest } from "../checksum.js";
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
  approved?: Placement,
) {
  components(path);
  const home = dirname(path);
  if (
    !isCuratedFileName(
      basename(path),
      code,
      approved?.destination === path ? "recorded" : "new",
    ) ||
    !allowedHomes(definition).some(
      (d) =>
        home === d ||
        (home.startsWith(`${d}/`) &&
          !d.startsWith("30 Assessments/") &&
          !d.startsWith("20 Tutorials")),
    )
  )
    throw new Error(
      "Use a curated filename in an approved existing Module folder. Put the owning Module first. Keep one printed year or use the first AY year for S1 and the second for S2.",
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

const resolutionFields = {
  edition: hex,
  archive: z
    .strictObject({ siteId: hex, sourceIdentity: hex, receipt: hex })
    .optional(),
  evidence: text,
  decision: z.enum(["source-only", "notice", "curated"]),
  placement: placement.optional(),
};
export const resolution = z
  .strictObject({ ...resolutionFields, replaces: text.optional() })
  .refine((r) => (r.decision === "curated") === !!r.placement)
  .refine(
    (r) =>
      !r.replaces || (!!r.placement && r.replaces !== r.placement.destination),
  );
export type Resolution = z.infer<typeof resolution>;
export function localSite(target: string) {
  return digest(JSON.stringify(["academic-os", "module", target]));
}
export function localIdentity(target: string, path: string) {
  return digest(JSON.stringify([target, path]));
}
const localOrigin = z.strictObject({
  target: text,
  boundSite: hex,
  role: z.enum(["lecture", "annotation", "revision"]),
  relatedEdition: hex.nullable(),
});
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
    local: localOrigin.optional(),
    pageSha256: hex.optional(),
    ...resolutionFields,
  })
  .refine((r) =>
    r.local
      ? !r.archive &&
        r.attempt === null &&
        r.siteId === localSite(r.local.target) &&
        r.sourceIdentity === localIdentity(r.local.target, r.relativePath) &&
        r.kind === "attachment" &&
        r.placement?.destination === r.relativePath &&
        r.placement.section === "lectures" &&
        r.placement.role ===
          (r.local.role === "annotation" ? "annotated" : "lecture") &&
        (r.local.relatedEdition === null) === (r.local.role === "lecture")
      : r.archive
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

const renamePlacement = z.strictObject({
  from: text,
  to: text,
  sha256: hex,
  block: z.strictObject({ from: text, to: text }).optional(),
});
const refilePlacement = z.strictObject({
  from: text,
  sha256: hex,
  placement,
  evidence: text,
});
export const curationEvent = z.union([
  record,
  z.strictObject({
    schema_version: z.literal(4),
    edition: hex,
    timestamp: z.iso.datetime(),
    rename: renamePlacement,
  }),
  z.strictObject({
    schema_version: z.literal(4),
    edition: hex,
    timestamp: z.iso.datetime(),
    refile: refilePlacement,
  }),
]);

export function refiledPlacement(
  prior: RecordRow | undefined,
  refile: z.infer<typeof refilePlacement>,
): RecordRow {
  const { from, sha256, placement: target, evidence } = refile;
  const to = target.destination;
  const code = basename(from).split("_")[0];
  const protectedRoles = ["hints", "solutions"];
  components(from);
  components(to);
  if (
    prior?.kind !== "attachment" ||
    prior.local ||
    /\.(?:png|jpe?g)$/iu.test(from) ||
    prior.placement?.destination !== from ||
    prior.sha256 !== sha256 ||
    (protectedRoles.includes(prior.placement.role) &&
      !protectedRoles.includes(target.role)) ||
    from.normalize("NFKC").toLowerCase() ===
      to.normalize("NFKC").toLowerCase() ||
    extname(from) !== extname(to) ||
    !code ||
    !isCuratedFileName(basename(to), code, "new")
  )
    throw new Error(
      "Curation refile requires unchanged managed attachment bytes, a distinct Module path, and a preserved protected role. Issued figures retain their saved page links.",
    );
  return { ...prior, placement: target, evidence };
}

export function renamedPlacement(
  prior: RecordRow | undefined,
  rename: z.infer<typeof renamePlacement>,
): RecordRow {
  const { from, to, sha256, block } = rename;
  const code = basename(from).split("_")[0];
  components(to);
  if (
    !prior?.placement ||
    prior.placement.destination !== from ||
    (prior.pageSha256 ?? prior.sha256) !== sha256 ||
    (block && prior.placement.block !== block.from) ||
    from === to ||
    dirname(from) !== dirname(to) ||
    extname(from) !== extname(to) ||
    !code ||
    !isCuratedFileName(basename(to), code)
  )
    throw new Error(
      "Curation rename requires the same edition, filed bytes, owning Module and folder.",
    );
  return {
    ...prior,
    placement: placement.parse({
      ...prior.placement,
      destination: to,
      block: block?.to ?? prior.placement.block,
    }),
  };
}
