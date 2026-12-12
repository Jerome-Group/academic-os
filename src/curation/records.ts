import { unnumberedSourcePath } from "./unnumbered-source-path.js";
import { editionKey } from "../imports/records.js";
import { basename, dirname } from "node:path";
import { z } from "zod";
import { deriveContextualStructure } from "../conformance/contextual-structure.js";
import { isCuratedFileName } from "../conformance/curated-filename.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { isDirectoryName } from "../conformance/value-shape.js";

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
  const { paths, tutorialLayout, importerRoots } =
    deriveContextualStructure(definition);
  return [
    artifactHomes.lecture,
    artifactHomes["personal-note"],
    artifactHomes.midterm,
    artifactHomes.final,
    "90 Resources/00 Unclassified",
    ...(tutorialLayout === "flat" ? [artifactHomes.tutorial] : []),
    ...paths.filter(
      (p) =>
        !importerRoots.has(p) &&
        p !== artifactHomes.project &&
        p !== artifactHomes.lab,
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

export type Decision = {
  key?: string;
  source?: string;
  site?: string;
  digest?: string;
  historical?: { path: string; decision: string };
  destination?: string;
};
const hex = z.string().regex(/^[a-f0-9]{64}$/u);
const recorded = z.strictObject({
  schema_version: z.literal(3),
  integration: z.literal("ntulearn"),
  role: z.enum(["attachment", "announcement", "page"]),
  source_id: z.string(),
  site_id: hex,
  source_identity: hex,
  version: hex,
  attempt_id: z.uuidv4(),
  source_path: z.string(),
  checksum: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
  evidence: z.string(),
  timestamp: z.string(),
  decision: z.enum(["curated", "source-only"]),
  destination: z.string().optional(),
});

function isAcademicCopy(path: string) {
  return Object.values(artifactHomes).some((home) =>
    path.startsWith(`${home}/`),
  );
}

export function editionOrHistoricalCopy(
  row: Record<string, unknown>,
): Decision | undefined {
  if (
    "site_id" in row ||
    "source_identity" in row ||
    (typeof row.source_id === "string" &&
      row.source_id.startsWith("ntulearn:edition:"))
  ) {
    const r = recorded.parse(row);
    const digest = r.checksum.slice(7);
    const key = editionKey(r.site_id, {
      sourceIdentity: r.source_identity,
      version: r.version,
      sha256: digest,
    });
    if (
      r.source_id !== `ntulearn:edition:${key}` ||
      (r.role === "attachment"
        ? r.version !== digest
        : r.destination !== undefined)
    )
      throw new Error("Edition reference mismatch.");
    if (r.destination) {
      components(r.destination);
      if (!isAcademicCopy(r.destination))
        throw new Error("Expected an academic copy.");
    }
    return {
      key,
      source: r.source_identity,
      site: r.site_id,
      digest,
      ...(r.destination ? { destination: r.destination } : {}),
    };
  }
  const digest =
    typeof row.checksum === "string"
      ? /^(?:sha256:)?([a-f0-9]{64})$/u.exec(row.checksum)?.[1]
      : undefined;
  const historical =
    typeof row.integration === "string" &&
    row.integration.toLowerCase() === "ntulearn" &&
    typeof row.source_path === "string" &&
    typeof row.decision === "string"
      ? { path: unnumberedSourcePath(row.source_path), decision: row.decision }
      : undefined;
  const destination =
    digest &&
    row.decision === "curated" &&
    typeof row.destination === "string" &&
    isAcademicCopy(row.destination)
      ? row.destination
      : undefined;
  if (!historical && !destination) return undefined;
  return {
    ...(digest ? { digest } : {}),
    ...(historical ? { historical } : {}),
    ...(destination ? { destination } : {}),
  };
}

export function moduleLookup(rows: Decision[], siteId: string) {
  const editions = new Map<string, Decision>();
  const historical = new Map<string, Decision>();
  const bySource = new Map<string, Set<string>>();
  const byDigest = new Map<string, Set<string>>();
  function include(map: Map<string, Set<string>>, key: string, path: string) {
    const set = map.get(key) ?? new Set<string>();
    set.add(path);
    map.set(key, set);
  }
  for (const row of rows) {
    if (row.key) editions.set(row.key, row);
    if (row.historical) historical.set(row.historical.path, row);
    if (!row.destination) continue;
    if (row.source && row.site === siteId)
      include(bySource, row.source, row.destination);
    if (row.digest) include(byDigest, row.digest, row.destination);
  }
  return { editions, historical, bySource, byDigest };
}
