import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { observeImports } from "../imports/observe.js";
import { decode } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import { recordFiling } from "../routine/material-trigger.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { type ReviewStatus, reconcile } from "./apply.js";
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
import { registerLectures } from "./register-lectures.js";
import { fileResearch } from "./research-filing.js";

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
  const result = await withMorningIndex(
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
      const reader = new FilingReader(
        directory,
        config.ntulearn,
        now,
        options.scheduled,
      );
      const modules: Awaited<ReturnType<typeof reconcile>>[] = [];
      const profiles: Awaited<ReturnType<typeof refreshProfile>>[] = [];
      const research: Awaited<ReturnType<typeof fileResearch>>[] = [];
      const galleries: ({ target: string; key: string } & GalleryResult)[] = [];
      const checked: typeof verified = [];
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
          if (route.kind === "module" && route.weekly !== null) {
            try {
              const confirm = async () => {
                await route.confirm();
                await route.weekly?.confirm();
              };
              const gallery = await fileGallery({
                publisher: forRoute({ ...route, confirm }),
                confirm,
                ...(route.weekly
                  ? { weeklyManifest: route.weekly.manifest }
                  : {}),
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
              const result = await fileResearch(
                site,
                index,
                forRoute(site.route),
                preview,
                directory,
              );
              checked.push(site);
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
              options.scheduled,
            );
            checked.push(site);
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
            gaps.push(...result.gaps.map((g) => `${target} · ${g}`));
          } catch (error) {
            gaps.push(`${target} Profile · ${reason(error)}`);
          }
        }
      });
      if (options.scheduled && !preview)
        await recordFiling(directory, now, report.attemptId ?? null, checked);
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
  if (
    !preview &&
    !options.site &&
    !options.decisions &&
    config.ntulearn?.lectureSourcesPath
  ) {
    try {
      const registration = await registerLectures(config, now, false);
      result.gaps.push(...registration.gaps);
      return { ...result, registration };
    } catch (error) {
      result.gaps.push(`Lecture registration · ${reason(error)}`);
    }
  }
  return result;
}
