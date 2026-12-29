import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { observeImports, type VerifiedSite } from "../imports/observe.js";
import { decode } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow, readSafeFile } from "../mounted/read-safe-file.js";
import {
  type MorningIndex,
  withMorningIndex,
} from "../routine/morning-index.js";
import { checkCopy, type ReviewStatus, reconcile } from "./apply.js";
import {
  fileGallery,
  type GalleryResult,
  galleryGaps,
  type WeeklyLessons,
} from "./gallery.js";
import { refreshProfile } from "./profile.js";
import { withPublisher } from "./publication.js";
import { FilingReader } from "./reader.js";
import { resolution } from "./records.js";
import { citesEdition, researchDecisions } from "./research.js";

async function checkResearch(
  { route, entries }: VerifiedSite,
  index: MorningIndex,
) {
  if (route.kind !== "research-project")
    throw new Error("Expected a research binding.");
  const text = await readSafeFile(
    route.root,
    researchProjectControlPaths.sourceRegister.split("/"),
    "Research register",
  );
  const decisions = researchDecisions(
    text,
    route.course.courseId,
    route.profile,
  );
  const pending = [];
  const equivalents: string[] = [];
  for (const entry of entries) {
    const matches = [];
    for (const row of decisions)
      if (
        row.source === entry.sourceIdentity &&
        (row.digest === entry.sha256 ||
          (row.equivalent && entry.kind === "page")) &&
        (await citesEdition(route, entry, row.receipt, index))
      )
        matches.push(row);
    const first = matches[0];
    if (!first || matches.length > 1) pending.push(entry.relativePath);
    else if (first.digest === entry.sha256)
      await checkCopy(route.root, first.destination, entry, index);
    else {
      const registered = decisions.find(
        (d) =>
          !d.equivalent &&
          d.source === first.source &&
          d.destination === first.destination &&
          d.digest === first.digest,
      );
      if (!registered)
        throw new Error(
          "The equivalent edition needs its original Research receipt.",
        );
      const local = await readSafeFile(
        route.root,
        first.destination.split("/"),
        "Registered Research copy",
      );
      const reference = {
        ...entry,
        version: first.digest,
        sha256: first.digest,
        bytes: Buffer.byteLength(local),
      };
      if (
        sha256(local) !== first.digest ||
        !(await citesEdition(route, reference, registered.receipt, index))
      )
        throw new Error(
          "Verify the original Research page and receipt before accepting its equivalent.",
        );
      await checkCopy(route.root, first.destination, reference, index);
      equivalents.push(entry.relativePath);
    }
  }
  return {
    target: route.target,
    verified: entries.length - pending.length,
    pending,
    equivalents,
  };
}

export async function fileImports(
  config: AcademicConfig,
  now: Date,
  options: {
    scheduled?: boolean;
    site?: string | undefined;
    preview?: boolean;
    decisions?: string | undefined;
  } = {},
) {
  if (options.scheduled && !config.ntulearn?.schedulePath)
    throw new Error("Morning filing is disconnected.");
  const preview = options.preview === true;
  const resolutions = options.decisions
    ? decode(
        await readNoFollow(options.decisions, 32 * 1024 * 1024),
        z.array(resolution),
        "reviewed decisions",
      )
    : [];
  const overrides = new Map(resolutions.map((r) => [r.edition, r]));
  if (overrides.size !== resolutions.length)
    throw new Error("Repeated reviewed edition.");
  return withMorningIndex(
    await resolveStateRoot(config),
    now,
    false,
    async (index, directory) => {
      const { routes, verified, report } = await observeImports(config, now, {
        index,
        manual: !options.scheduled,
        site: options.site,
        compare: !preview,
      });
      const gaps = [...report.gaps];
      const reader = new FilingReader(directory, config.ntulearn, now);
      const modules: Awaited<ReturnType<typeof reconcile>>[] = [];
      const profiles: Awaited<ReturnType<typeof refreshProfile>>[] = [];
      const research: Awaited<ReturnType<typeof checkResearch>>[] = [];
      const galleries: ({ target: string; key: string } & GalleryResult)[] = [];
      const reviewed = new Map<string, ReviewStatus>();
      await withPublisher(directory, async (getBinary) => {
        for (const route of routes) {
          const { course, root, target } = route;
          const site = verified.find(
            (s) => s.route.course.siteId === course.siteId,
          );
          const forRoute = (bound: typeof route) => async () => {
            const binary = await getBinary();
            await bound.confirm();
            return binary;
          };
          let lessons: WeeklyLessons | undefined;
          if (route.kind === "module") {
            try {
              const gallery = await fileGallery({
                publisher: forRoute(route),
                confirm: route.confirm,
                moduleRoot: root,
                code: root.split("/").at(-1) ?? "",
                siteRoot: course.destination,
                siteId: course.siteId,
                stateRoot: join(directory, sha256(root)),
                preview,
              });
              lessons = gallery.lessons;
              galleries.push({ target, key: course.key, ...gallery.report });
              gaps.push(...galleryGaps(course.key, gallery.report.issues));
            } catch (error) {
              gaps.push(`${course.key} gallery · ${reason(error)}`);
            }
          }
          if (!site) continue;
          const outcomes = new Map<string, ReviewStatus>();
          try {
            if (route.kind === "research-project") {
              const result = await checkResearch(site, index);
              research.push(result);
              if (result.pending.length)
                gaps.push(
                  `${target} · check ${result.pending.length} new or disputed Research citations.`,
                );
              continue;
            }
            const result = await reconcile(
              site,
              index,
              directory,
              forRoute(site.route),
              now,
              preview,
              overrides,
              outcomes,
              reader,
              lessons,
            );
            modules.push(result);
            for (const item of result.issues)
              gaps.push(`${course.key} · ${item.path} · ${item.reason}`);
          } catch (error) {
            gaps.push(`${course.key} filing · ${reason(error)}`);
          } finally {
            for (const [edition, status] of outcomes)
              reviewed.set(edition, status);
          }
        }
        const targets = new Set(
          verified
            .filter((s) => s.route.kind === "module" && s.route.active)
            .map((s) => s.route.target),
        );
        for (const target of targets) {
          try {
            const result = await refreshProfile(
              config,
              target.split("/")[1] ?? "",
              now,
              verified.filter((s) => s.route.target === target),
              index,
              directory,
              getBinary,
              preview,
            );
            profiles.push(result);
            gaps.push(...result.gaps.map((g) => target + " · " + g));
          } catch (error) {
            gaps.push(target + " Profile · " + reason(error));
          }
        }
      });
      const decisions = resolutions.map(({ edition }) => ({
        edition,
        status: reviewed.get(edition) ?? ("not-admitted" as const),
      }));
      for (const { edition, status } of decisions) {
        if (status === "disputed")
          gaps.push(
            `Reviewed edition ${edition} · disputed placement or evidence.`,
          );
        if (status === "interrupted")
          gaps.push(
            `Reviewed edition ${edition} · filing interrupted. Check site gaps and retry the same decision.`,
          );
        if (status === "not-admitted")
          gaps.push(
            `Reviewed edition ${edition} · did not reach a verified Module filing.`,
          );
      }
      return {
        mode: options.scheduled ? "morning" : "manual",
        preview,
        imports: report,
        modules,
        profiles,
        research,
        galleries,
        ...(decisions.length ? { reviewed: decisions } : {}),
        gaps,
        work: index.work,
        readerAttempts: reader.attempts,
      };
    },
    "filing",
  );
}
