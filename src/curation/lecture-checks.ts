import { realpath } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import { decode } from "../imports/records.js";
import { importPlan, reason } from "../imports/targets.js";
import {
  independentFile,
  readNoFollow,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { verifiedFiling } from "./gallery.js";
import { checkIllustrations, sha } from "./gallery-lesson.js";
import type { LectureBinding, LectureSource } from "./lecture-editions.js";
import { type Publisher, stageExclusive } from "./publication.js";

export const check = z.strictObject({
  siteId: sha,
  target: z.string(),
  videoSha256: sha,
  lessonPath: z.string(),
  lessonSha256: sha,
  textSha256: sha,
  sourceEdition: sha,
  sourceSha256: sha,
  reviewPath: z.string(),
  reviewSha256: sha,
  pages: z.array(z.int().positive()).min(1).max(1000),
});
export const handoff = z.strictObject({
  schemaVersion: z.literal(1),
  producer: z.literal("ntulearn"),
  kind: z.literal("lecture-checks"),
  sourcesSha256: sha,
  checks: z.array(z.unknown()).max(2000),
});
const url = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export async function publishChecks(input: {
  config: AcademicConfig;
  directory: string;
  bindings: LectureBinding[];
  pages: Map<string, number>;
  sources: LectureSource[];
  publish: Publisher;
  preview: boolean;
  confirm: () => Promise<void>;
  digest: string;
  path: string;
}) {
  const { path, config } = input;
  const gaps: string[] = [],
    files: string[] = [];
  if (!(await optionalLstat(path))) return { files, gaps };
  if ((await realpath(path)) !== path)
    throw new Error("Use the original lecture check receipt.");
  await independentFile(path);
  const receipt = await readNoFollow(path, 8 * 1024 * 1024);
  const batch = decode(receipt, handoff, "lecture checks");
  if (batch.sourcesSha256 !== input.digest)
    throw new Error("Waiting for checks against the current lecture editions.");
  if (!batch.checks.length) return { files, gaps };
  const plan = await importPlan(config, true);
  for (const raw of batch.checks) {
    try {
      const r = check.parse(raw);
      const base = `Recordings/${r.videoSha256}`;
      const binding = input.bindings.find(
        (b) => b.siteId === r.siteId && b.target === r.target,
      );
      const source = input.sources.find(
        (s) =>
          s.siteId === r.siteId &&
          s.target === r.target &&
          s.edition === r.sourceEdition &&
          s.sha256 === r.sourceSha256,
      );
      const route = plan.routes.find(
        (b) =>
          b.course.siteId === r.siteId &&
          b.target === r.target &&
          b.destination === "lec",
      );
      if (
        !binding ||
        !source ||
        route?.kind !== "module" ||
        route.root !== binding.root ||
        r.lessonPath !== `${base}/Lesson.md` ||
        r.reviewPath !== `${base}/Notes/${r.reviewSha256}.md` ||
        r.pages.some((p) => p > (input.pages.get(source.edition) ?? 0)) ||
        new Set(r.pages).size !== r.pages.length
      )
        throw new Error(
          "Verify the registered edition, recording identity and cited pages.",
        );
      const read = async () => {
        const lesson = await verifiedFiling(
          binding,
          route.course.destination,
          input.directory,
          r,
        );
        if (source.week !== null && lesson.week !== source.week)
          throw new Error("Check the lecture week before linking this note.");
        const file = await resolveSafeFile(
          route.course.destination,
          r.reviewPath.split("/"),
          "Lecture check",
        );
        await independentFile(file);
        const body = await readNoFollow(file, 1024 * 1024);
        if (sha256(body) !== r.reviewSha256 || !body.trim())
          throw new Error("Check the reviewed note digest.");
        checkIllustrations(body, []);
        return { body, lesson: lesson.path };
      };
      const { body, lesson } = await read();
      const link = url(relative(dirname(lesson), source.path));
      const proof = sha256(
        JSON.stringify([
          source.edition,
          r.videoSha256,
          r.lessonSha256,
          r.reviewSha256,
          r.pages,
        ]),
      );
      const file = `${lesson.slice(0, -3)} Notes ${proof.slice(0, 12)}.md`;
      const target = join(binding.root, file);
      const text = `[Lecture](<./${url(basename(lesson))}>) · [Source pages ${r.pages.join(", ")}](<${link}#page=${r.pages[0]}>)\n\n${body.trim()}\n\nSource edition \`${source.edition}\` · Review \`${r.reviewSha256}\`\n`;
      const verify = async (f: string) => {
        await independentFile(f);
        if ((await readNoFollow(f, 2 * 1024 * 1024)) !== text)
          throw new Error(
            "Keep the edited companion note. Confirm its edition.",
          );
      };
      if (await optionalLstat(target)) await verify(target);
      else if (!input.preview) {
        await stageExclusive(
          async () => {
            const binary = await input.publish();
            await route.confirm();
            await input.confirm();
            if (
              (await readNoFollow(path, 8 * 1024 * 1024)) !== receipt ||
              (await read()).lesson !== lesson ||
              (await readNoFollow(
                config.ntulearn?.lectureSourcesPath ?? "",
                32 * 1024 * 1024,
              ).then(sha256)) !== input.digest
            )
              throw new Error(
                "The registered lecture or review changed before publication.",
              );
            return binary;
          },
          target,
          (h) => h.writeFile(text),
          verify,
        );
        await verify(target);
      }
      if (!files.includes(file)) files.push(file);
    } catch (error) {
      gaps.push(
        error instanceof z.ZodError ? "Invalid lecture check." : reason(error),
      );
    }
  }
  return { files, gaps };
}
