import { opendir, realpath } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { sha256Bytes } from "../checksum.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import type { ValidatedDefinition } from "../conformance/validate-definition.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import type { VerifiedSite } from "../imports/observe.js";
import {
  readBytesNoFollow,
  readSafeFile,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { excerpt } from "./evidence.js";
import { type CourseSource, courseFacts } from "./profile-facts.js";

function candidate(file: string) {
  return (
    /\.(?:pdf|txt|md)$/iu.test(file) &&
    /(?:assessment|course[ _-]*(?:outline|info|guide|syllabus)|syllabus|grading|weightage|revised[ _-]*date|reschedul|topic[ _-]*\d)/iu.test(
      file,
    ) &&
    !/(?:draft|personal|practice|(?:past|old)[ _-]*paper|answer|solution|sample|attendance|feedback|grades\b|marks list|student list|[\\\0\r\n])/iu.test(
      file,
    )
  );
}

async function* localFiles(root: string) {
  const folders = [
    "",
    "00 Module Admin",
    artifactHomes.lecture,
    artifactHomes.resource,
  ];
  for (const folder of folders) {
    const path = join(root, folder);
    if (!(await optionalLstat(path))) continue;
    if ((await realpath(path)) !== path)
      throw new Error("Use ordinary folders for Profile sources.");
    for await (const entry of await opendir(path)) {
      const file = join(folder, entry.name);
      if (entry.name.startsWith(".")) continue;
      if (
        folder === artifactHomes.resource &&
        entry.isDirectory() &&
        /course|outline|information|unclassified/iu.test(entry.name)
      )
        folders.push(file);
      if (entry.isFile() && candidate(entry.name)) yield file;
    }
  }
}

export async function collectFacts(
  root: string,
  definition: ValidatedDefinition,
  sites: VerifiedSite[],
  index: MorningIndex,
  directory: string,
) {
  const sources: CourseSource[] = [];
  const stamps = new Map<string, () => Promise<boolean>>();
  const seen = new Set<string>();
  const gaps: string[] = [];
  const read = async (base: string, file: string, expected?: string) => {
    if (base !== root && expected && seen.has(expected)) return;
    const path = await resolveSafeFile(
      base,
      file.split("/"),
      "Course material",
    );
    const stamp = () => fileStamp(base, file, true);
    const observed = await stamp();
    const { digest, value } = await index.observe(
      "profile-v1/" +
        definition.code +
        "/" +
        definition.academicYear +
        "/" +
        definition.semester +
        "/" +
        (expected ?? "local") +
        "/" +
        path,
      stamp,
      async () => {
        const digest = sha256Bytes(
          await readBytesNoFollow(path, 64 * 1024 * 1024),
        );
        if (expected && digest !== expected)
          throw new Error("Course evidence changed.");
        const text = await excerpt(path, directory, true);
        return {
          digest,
          value: courseFacts(file, text, definition, !!expected),
        };
      },
    );
    if (expected && expected !== digest)
      throw new Error("Course evidence changed.");
    if (!value.topic && !value.assessments.length) {
      if (
        expected &&
        /(?:assessment[ _-]*(?:tasks|components|plan|overview)|revised[ _-]*date)/iu.test(
          basename(file),
        )
      )
        gaps.push(`Confirm the facts in ${basename(file)}.`);
      return;
    }
    if (seen.has(digest)) return;
    seen.add(digest);
    stamps.set(path, async () => (await stamp()) === observed);
    const link =
      base === root
        ? "../" +
          file
            .split("/")
            .map((s) => encodeURIComponent(s))
            .join("/")
        : pathToFileURL(path).href;
    sources.push({
      ...value,
      sha256: digest,
      link: link.replaceAll("(", "%28").replaceAll(")", "%29"),
      file,
    });
  };
  const local = [];
  for await (const file of localFiles(root)) local.push(file);
  const receipts = new Map<string, string>();
  if (local.length) {
    const register = await readSafeFile(
      root,
      paths.curationRegister.split("/"),
      "Curation Register",
    );
    for (const row of moduleDecisions(register).values())
      if (row.placement)
        receipts.set(row.placement.destination, row.pageSha256 ?? row.sha256);
  }
  for (const file of local.sort()) await read(root, file, receipts.get(file));
  for (const site of sites) {
    if (
      site.route.root !== root ||
      site.route.kind !== "module" ||
      !site.route.active
    )
      throw new Error("Wrong Profile target.");
    for (const entry of site.entries)
      if (candidate(entry.relativePath))
        await read(
          site.route.course.destination,
          entry.relativePath,
          entry.sha256,
        );
  }
  const confirm = async () => {
    for (const site of sites) await site.route.confirm();
    for (const unchanged of stamps.values())
      if (!(await unchanged()))
        throw new Error("Profile source changed. Retry with the new edition.");
  };
  return { sources, confirm, gaps };
}
