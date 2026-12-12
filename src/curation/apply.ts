import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  stageExclusive,
  appendIfUnchanged,
  withPublisher,
  finishPrior,
} from "./publication.js";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, extname, join, relative } from "node:path";
import { z } from "zod";
import { resolveStateRoot, type AcademicConfig } from "../config/index.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import {
  observeImports,
  verifyBytes,
  type VerifiedSite,
} from "../imports/observe.js";
import { decode, editionKey, type Edition } from "../imports/records.js";
import type { Route } from "../imports/targets.js";
import {
  readNoFollow,
  readSafeFile,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { checkDestination, components } from "./records.js";
import { reviewSites } from "./review.js";

const decision = z
  .strictObject({
    target: z.string().min(1),
    edition: z.string().regex(/^[0-9a-f]{64}$/u),
    evidence: z.string().trim().min(1).max(1024),
    decision: z.enum(["source-only", "curated"]),
    destination: z.string().min(1).max(2048).optional(),
  })
  .refine((d) => (d.decision === "curated") === (d.destination !== undefined));
type Decision = z.infer<typeof decision>;

function selection(verified: VerifiedSite[], input: Decision) {
  for (const { route, entries, attemptId } of verified) {
    if (route.target !== input.target || route.kind !== "module") continue;
    const entry = entries.find(
      (e) => editionKey(route.course.siteId, e) === input.edition,
    );
    if (entry) return { route, entry, attemptId };
  }
  throw new Error(
    "No current verified Module edition matches this decision. Run imports curate again.",
  );
}

async function ensureCopy(
  binary: string,
  route: Route,
  entry: Edition,
  destination: string,
) {
  const { root } = route;
  const target = join(root, destination);
  const existing = await optionalLstat(target);
  if (existing) {
    await verifyBytes(
      root,
      { ...entry, relativePath: destination },
      "academic-copy",
    ).catch(() => {
      throw new Error(
        "Destination occupied by different, linked or unreadable material. Preserve it and choose another name.",
      );
    });
    const directory = await open(
      dirname(target),
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
    return;
  }
  const source = await resolveSafeFile(
    route.course.destination,
    entry.relativePath.split("/"),
    "Source",
  );
  await stageExclusive(
    binary,
    target,
    async (file) => {
      const original = await open(
        source,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        if (!(await original.stat()).isFile())
          throw new Error("Expected an ordinary attachment.");
        await file.writeFile(original.createReadStream({ autoClose: false }));
      } finally {
        await original.close();
      }
    },
    (temporary) =>
      verifyBytes(
        root,
        { ...entry, relativePath: relative(root, temporary) },
        "academic-copy",
      ),
  );
}

export async function curate(
  config: AcademicConfig,
  now: Date,
  apply?: string,
) {
  if (!apply) {
    const { report, verified } = await observeImports(config, now);
    const { sites, gaps } = await reviewSites(verified);
    return { sites, gaps: [...report.gaps, ...gaps] };
  }
  const input = decode(
    await readNoFollow(apply, 16384),
    decision,
    "edition decision",
  );
  return withMorningIndex(
    await resolveStateRoot(config),
    now,
    false,
    async (index, directory) => {
      const current = async () =>
        selection(
          (await observeImports(config, now, { index, compare: false }))
            .verified,
          input,
        );
      const [semester, code, extra] = input.target.split("/");
      if (!semester || !code || extra !== undefined)
        throw new Error("Expected a configured Module target.");
      const { moduleRoot: root } = await resolveTarget(
        resolveConfiguredAuditTarget(config, semester, code),
      );
      const register = await resolveSafeFile(
        root,
        paths.curationRegister.split("/"),
        "Curation Register",
      );
      const before = await readNoFollow(register);
      const prior = moduleDecisions(before).find(
        (d) => d.key === input.edition,
      );
      const { destination } = input;
      if (prior) {
        if (prior.destination !== destination || !prior.digest)
          throw new Error("This edition already has a different decision.");
        if (destination)
          await verifyBytes(
            root,
            { relativePath: destination, sha256: prior.digest, bytes: null },
            "academic-copy",
          );
        // The importer may already have moved on. Clearing a proven capture
        // does not publish anything or authorize another placement.
        if (!(await finishPrior(register, before, input))) await current();
        return { outcome: "unchanged", edition: input.edition, gaps: [] };
      }
      const { route, entry, attemptId } = await current();
      if (route.root !== root)
        throw new Error("Module root changed before placement.");
      const { course } = route;
      const definition = () =>
        readSafeFile(root, paths.definition.split("/"), "Module Definition");
      const approved = await definition();
      await verifyBytes(course.destination, entry);
      if (destination) {
        if (
          entry.kind !== "attachment" ||
          extname(entry.relativePath).toLowerCase() !== extname(destination)
        )
          throw new Error(
            "Only an attachment with a matching extension can be placed.",
          );
        checkDestination(destination, code, approved);
      }
      const confirm = async () => {
        const next = await current();
        if (
          (await definition()) !== approved ||
          next.route.root !== root ||
          next.attemptId !== attemptId ||
          next.route.destination !== route.destination ||
          next.entry.relativePath !== entry.relativePath ||
          (await resolveSafeFile(
            root,
            components(paths.curationRegister),
            "Curation Register",
          )) !== register
        )
          throw new Error(
            "Import changed before recording. Inspect any placed copy and retry.",
          );
        if (destination)
          await verifyBytes(
            root,
            { ...entry, relativePath: destination },
            "academic-copy",
          );
      };
      await withPublisher(directory, (binary) =>
        appendIfUnchanged(
          binary,
          register,
          before,
          JSON.stringify({
            schema_version: 3,
            source_id: `ntulearn:edition:${input.edition}`,
            site_id: course.siteId,
            source_identity: entry.sourceIdentity,
            version: entry.version,
            attempt_id: attemptId,
            integration: "ntulearn",
            role: entry.kind,
            source_path: entry.relativePath,
            checksum: `sha256:${entry.sha256}`,
            decision: input.decision,
            destination,
            evidence: input.evidence,
            timestamp: now.toISOString(),
          }),
          async () => {
            if (destination)
              await ensureCopy(binary, route, entry, destination);
          },
          confirm,
        ),
      );
      return { outcome: "recorded", edition: input.edition, gaps: [] };
    },
  );
}
