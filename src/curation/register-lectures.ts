import { lstat, realpath, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { decode } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import {
  independentFile,
  readNoFollow,
  readSafeFile,
} from "../mounted/read-safe-file.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  type MorningIndex,
  withMorningIndex,
} from "../routine/morning-index.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { publishChecks } from "./lecture-checks.js";
import {
  type LectureBinding,
  type LectureSource,
  lectureEditions,
  sourceRow,
} from "./lecture-editions.js";
import {
  finishExchange,
  type Publisher,
  replaceText,
  requireNoPendingExchange,
  stageExclusive,
  withPublisher,
} from "./publication.js";
import { studyMap } from "./relationships.js";

const feed = z.strictObject({
  schemaVersion: z.literal(1),
  producer: z.literal("academic-os"),
  kind: z.literal("lecture-sources"),
  sources: z.array(sourceRow),
});
const recovery = z.strictObject({
  root: z.string(),
  date: z.iso.datetime(),
  before: z.strictObject({ register: z.string(), map: z.string() }),
  digest: z.string(),
});
const max = 32 * 1024 * 1024;
async function saveNew(publish: Publisher, path: string, body: string) {
  if (!(await optionalLstat(path)))
    await stageExclusive(
      publish,
      path,
      (h) => h.writeFile(body),
      async (staged) => {
        if ((await readNoFollow(staged, max)) !== body)
          throw new Error("Incomplete registration evidence.");
      },
    );
  if ((await readNoFollow(path, max)) !== body)
    throw new Error("Registration evidence differs.");
}
async function catalog(
  b: LectureBinding,
  resolve: () => Promise<string>,
  now: Date,
  index: MorningIndex,
  directory: string,
  publish: Publisher,
  preview: boolean,
) {
  const { root, code, target } = b;
  const read = (file: string) =>
    readSafeFile(root, file.split("/"), "Lecture registration");
  const definition = await read(paths.definition);
  const checked = validateDefinition(
    definition,
    code,
    target.split("/")[0] ?? "",
  );
  if (!checked.definition || checked.findings.some((f) => f.status !== "pass"))
    throw new Error("Verify the Module Definition.");
  const stem = join(directory, `lectures-${sha256(root)}`);
  const path = `${stem}.pending.json`;
  const saved = (await optionalLstat(path))
    ? decode(
        await readNoFollow(path, max),
        recovery,
        "pending lecture registration",
      )
    : undefined;
  const before = saved?.before ?? {
    register: await read(paths.curationRegister),
    map: await read(paths.sourceMap),
  };
  const map = studyMap(before.map);
  const date = saved?.date ?? now.toISOString();
  const plan = await lectureEditions(
    b,
    definition,
    map,
    [...moduleDecisions(before.register).values()],
    index,
    directory,
    new Date(date),
  );
  const after = {
    map: plan.mapChanged ? `${JSON.stringify(map, null, 2)}\n` : before.map,
    register:
      before.register +
      (plan.added.length && before.register && !before.register.endsWith("\n")
        ? "\n"
        : "") +
      plan.added.map((r) => `${JSON.stringify(r)}\n`).join(""),
  };
  const changes = [
    [paths.sourceMap, before.map, after.map],
    [paths.curationRegister, before.register, after.register],
  ] as const;
  const digest = sha256(JSON.stringify([target, b.siteId, definition, after]));
  const body = JSON.stringify({ root, date, before, digest });
  if (
    saved &&
    (saved.root !== root || saved.digest !== digest || !plan.added.length)
  )
    throw new Error(
      "Restore the original editions for the pending registration.",
    );
  const confirm = async (done: boolean) => {
    if (
      (await resolve()) !== root ||
      (await read(paths.definition)) !== definition
    )
      throw new Error("Module identity changed.");
    for (const [file, old, next] of changes) {
      const text = await read(file);
      if (done ? text !== next : text !== old && text !== next)
        throw new Error("Module records were edited during registration.");
    }
    await plan.confirm();
  };
  await confirm(false);
  if (!saved)
    for (const [file] of changes)
      await requireNoPendingExchange(join(root, file));
  if (plan.added.length) {
    moduleDecisions(after.register);
    studyMap(after.map);
    if (!preview) {
      const guarded: Publisher = async () => {
        await confirm(false);
        return publish();
      };
      await saveNew(guarded, `${stem}-${sha256(body)}.recovery.json`, body);
      await saveNew(guarded, path, body);
      for (const [file, old, next] of changes)
        if (old !== next) {
          await confirm(false);
          await replaceText(guarded, join(root, file), old, next);
        }
      await confirm(true);
      if ((await readNoFollow(path, max)) !== body)
        throw new Error("Check pending registration before retry.");
      await unlink(path);
    }
  }
  return { ...plan, confirm: () => confirm(!preview) };
}

async function publishFeed(
  config: AcademicConfig,
  directory: string,
  path: string,
  publish: Publisher,
  preview: boolean,
  sources: LectureSource[],
  confirm: () => Promise<void>,
) {
  const parent = dirname(path);
  for (let p = parent; p !== dirname(p); p = dirname(p))
    if (await optionalLstat(join(p, ".git")))
      throw new Error("Keep the lecture feed outside a checkout.");
  const dir = await lstat(parent);
  if (
    basename(path) !== "lectures.json" ||
    !dir.isDirectory() ||
    (await realpath(parent)) !== parent ||
    dir.uid !== process.getuid?.() ||
    (dir.mode & 0o077) !== 0 ||
    [config.driveMount, config.ntulearn?.libraryRoot].some(
      (r) => r && isContainedBy(r, parent),
    )
  )
    throw new Error(
      "Use a private directory outside Drive and the library for lectures.json.",
    );
  const body = `${JSON.stringify(feed.parse({ schemaVersion: 1, producer: "academic-os", kind: "lecture-sources", sources }))}\n`;
  const prior = await optionalLstat(path);
  if (prior) {
    await independentFile(path);
    if (prior.uid !== dir.uid || (prior.mode & 0o077) !== 0)
      throw new Error("Check lecture feed ownership.");
  }
  const before = prior ? await readNoFollow(path, max) : null;
  if (before !== null) decode(before, feed, "previous lecture feed");
  const guard = async () => {
    const binary = await publish();
    await confirm();
    const current = await lstat(parent);
    if (
      current.dev !== dir.dev ||
      current.ino !== dir.ino ||
      current.uid !== dir.uid ||
      (current.mode & 0o077) !== 0 ||
      (await realpath(parent)) !== parent
    )
      throw new Error("Recheck the private lecture feed directory.");
    return binary;
  };
  await confirm();
  if (!preview) {
    const backup = join(
      directory,
      `lecture-feed-${sha256(path)}-${sha256(body)}.before`,
    );
    if (body === before && (await optionalLstat(backup))) {
      const old = await readNoFollow(backup, max);
      await finishExchange(path, body, (text) => text === old, false);
      await unlink(backup);
    } else if (before === null) await saveNew(guard, path, body);
    else if (body !== before) {
      await saveNew(guard, backup, before);
      await replaceText(guard, path, before, body);
      await unlink(backup);
    }
    if ((await readNoFollow(path, max)) !== body)
      throw new Error("Verify the current lecture feed.");
  }
  return { changed: before !== body, sha256: sha256(body) };
}

export async function registerLectures(
  config: AcademicConfig,
  now: Date,
  preview: boolean,
) {
  const state = await resolveStateRoot(config);
  const t = performance.now();
  return withMorningIndex(
    state,
    now,
    false,
    async (index, directory) =>
      withPublisher(directory, async (publish) => {
        const gaps: string[] = [],
          duplicates: string[] = [],
          checks: string[] = [],
          registrations: LectureSource[] = [];
        const options = config.ntulearn;
        const sources: LectureSource[] = [];
        const confirmations: Array<() => Promise<void>> = [];
        const bindings: LectureBinding[] = [];
        const pages = new Map<string, number>();
        let published: { changed: boolean; sha256: string } | undefined;
        const targets = new Set<string>();
        const selected = options?.scheduledCourseIds ?? [];
        if (!options || !selected.length || !options.lectureSourcesPath)
          gaps.push(
            "Select the active lecture sites and configure a private lectureSourcesPath.",
          );
        else {
          for (const id of selected) {
            const bound = options.bindings[id];
            if (!bound) {
              gaps.push("An enrolled site has no binding.");
              continue;
            }
            if (bound.role !== "lec") continue;
            const target = bound.module;
            const [semester, code, extra] = target.split("/");
            if (
              !semester ||
              semester !== config.activeSemester ||
              !code ||
              extra !== undefined ||
              selected.filter(
                (i) =>
                  options.bindings[i]?.role === "lec" &&
                  options.bindings[i]?.module === target,
              ).length !== 1
            ) {
              gaps.push(`${target} · Confirm one active lecture site.`);
              continue;
            }
            targets.add(target);
            try {
              const resolve = async () =>
                (
                  await resolveTarget(
                    resolveConfiguredAuditTarget(config, semester, code),
                  )
                ).moduleRoot;
              const b = {
                root: await resolve(),
                code,
                target,
                siteId: sha256(id),
              };
              const found = await catalog(
                b,
                resolve,
                now,
                index,
                directory,
                publish,
                preview,
              );
              confirmations.push(found.confirm);
              bindings.push(b);
              sources.push(...found.sources);
              for (const [key, value] of found.pages) pages.set(key, value);
              registrations.push(
                ...found.sources.filter((s) =>
                  found.added.some((r) => r.edition === s.edition),
                ),
              );
              gaps.push(...found.gaps.map((g) => `${target} · ${g}`));
              duplicates.push(...found.duplicates.map((p) => `${target}/${p}`));
            } catch (error) {
              gaps.push(`${target} · ${reason(error)}`);
            }
          }
          if (!targets.size) gaps.push("No active lecture bindings.");
          else if (bindings.length)
            try {
              sources.sort((a, b) => a.edition.localeCompare(b.edition));
              const confirm = async () => {
                for (const f of confirmations) await f();
              };
              published = await publishFeed(
                config,
                directory,
                options.lectureSourcesPath,
                publish,
                preview,
                sources,
                confirm,
              );
              if (
                options.lectureChecksPath &&
                (!preview || !published.changed)
              ) {
                const notes = await publishChecks({
                  config,
                  directory,
                  bindings,
                  pages,
                  sources,
                  publish,
                  preview,
                  confirm,
                  digest: published.sha256,
                  path: options.lectureChecksPath,
                });
                checks.push(...notes.files);
                gaps.push(...notes.gaps);
              }
            } catch (error) {
              gaps.push(reason(error));
            }
        }
        const report = {
          schemaVersion: 1,
          preview,
          observedAt: now.toISOString(),
          targets: [...targets],
          registered: registrations.length,
          registrations,
          sources: sources.length,
          published,
          checks,
          duplicates,
          gaps,
          elapsedMs: Math.round(performance.now() - t),
          work: index.work,
          readerAttempts: [],
        };
        if (!preview)
          await writeFileAtomically(
            join(directory, "lecture-status.json"),
            `${JSON.stringify(report)}\n`,
            0o600,
          );
        return report;
      }),
    "filing",
  );
}
