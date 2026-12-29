import { mkdir, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import { inspectTaskRegister } from "../conformance/validate-task-register.js";
import type { VerifiedSite } from "../imports/observe.js";
import { decode } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow, readSafeFile } from "../mounted/read-safe-file.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  type MorningIndex,
  withMorningIndex,
} from "../routine/morning-index.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import {
  addedFolders,
  type Controls,
  changes,
  fields,
  identity,
  profilePlan,
} from "./profile-plan.js";
import { collectFacts } from "./profile-sources.js";
import {
  type Publisher,
  replaceText,
  requireNoPendingExchange,
  stageExclusive,
  withPublisher,
} from "./publication.js";

const managed = z.strictObject({
  teaching: z.string(),
  assessment: z.string(),
  links: z.array(z.string()),
});
const checkpoint = z.strictObject({
  date: z.string().regex(/^\d{4}-\d\d-\d\d$/u),
  before: z.strictObject({
    definition: z.string(),
    sourceMap: z.string(),
    profile: z.string(),
  }),
  previous: managed.optional(),
  fingerprint: z.string(),
});
const envelope = z.strictObject({
  version: z.literal(1),
  root: z.string(),
  digest: z.string(),
  body: z.string(),
});
function encode(root: string, value: unknown) {
  const body = JSON.stringify(value);
  return JSON.stringify({
    version: 1,
    root,
    digest: sha256(root + body),
    body,
  });
}
async function load<T>(path: string, root: string, schema: z.ZodType<T>) {
  if (!(await optionalLstat(path))) return;
  const record = decode(
    await readNoFollow(path, 32 * 1024 * 1024),
    envelope,
    "Profile state",
  );
  if (record.root !== root || record.digest !== sha256(root + record.body))
    throw new Error("Verify the private Profile checkpoint.");
  return decode(record.body, schema, "Profile state");
}

async function controls(root: string): Promise<Controls> {
  const read = (field: keyof Controls) =>
    readSafeFile(root, paths[field].split("/"), paths[field]);
  return {
    definition: await read("definition"),
    sourceMap: await read("sourceMap"),
    profile: await read("profile"),
  };
}
async function ensureFolder(root: string, folder: string) {
  let path = root;
  for (const name of folder.split("/")) {
    path = join(path, name);
    if (!(await optionalLstat(path))) await mkdir(path);
    if (
      (await realpath(path)) !== path ||
      !(await optionalLstat(path))?.isDirectory()
    )
      throw new Error("Check the issued assessment folder.");
  }
}

export async function refreshProfile(
  config: AcademicConfig,
  code: string,
  now: Date,
  sites: VerifiedSite[],
  index: MorningIndex,
  directory: string,
  publisher: Publisher,
  preview: boolean,
) {
  const started = performance.now();
  const semester = config.activeSemester;
  const target = `${semester}/${code}`;
  const resolve = async () =>
    (await resolveTarget(resolveConfiguredAuditTarget(config, semester, code)))
      .moduleRoot;
  const root = await resolve();
  const key = join(directory, `profile-${sha256(root)}`);
  const state = `${key}.json`;
  const journal = `${key}.pending.json`;
  const saved = await load(journal, root, checkpoint);
  const live = await controls(root);
  const before = saved?.before ?? live;
  const definition = identity(before, code, semester);
  const previous = saved ? saved.previous : await load(state, root, managed);
  const { sources, confirm, gaps } = await collectFacts(
    root,
    definition,
    sites,
    index,
    directory,
  );
  const date =
    saved?.date ??
    new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const { after, managed: next } = profilePlan(
    before,
    previous,
    sources,
    gaps,
    date,
  );
  const missingBinding =
    "| Confirmed offering and enrollment | No active course or Task binding | Registration and official teaching plan |";
  const bound = async () =>
    !!inspectTaskRegister(
      await readSafeFile(root, paths.taskRegister.split("/"), "Task Register"),
    ).valid?.value.list_id;
  const correctBinding =
    after.profile.includes(missingBinding) && (await bound());
  if (correctBinding)
    after.profile = after.profile.replace(
      missingBinding,
      "| Confirmed offering and enrollment | The [Task Register](30%20Task%20Register.json) has a list binding. Registration remains unknown. | Registration and official teaching plan |",
    );
  identity(after, code, semester);
  const updates = changes(before, after);
  const folders = addedFolders(before, after);
  const fingerprint = sha256(JSON.stringify({ sources, after, folders }));
  if (saved && saved.fingerprint !== fingerprint)
    throw new Error(
      "The interrupted Profile refresh needs its original evidence. Preserve the checkpoint.",
    );
  const check = async () => {
    if (correctBinding && !(await bound()))
      throw new Error("Task binding changed. Retry Profile refresh.");
    if ((await resolve()) !== root) throw new Error("Module identity changed.");
    await confirm();
    const current = await controls(root);
    for (const k of fields)
      if (current[k] !== before[k] && current[k] !== after[k])
        throw new Error("Module controls were edited during Profile refresh.");
  };
  if (updates.length || saved) {
    await check();
    for (const k of fields)
      if (!saved || before[k] === after[k])
        await requireNoPendingExchange(join(root, paths[k]));
    if (!preview) {
      const body = encode(root, { date, before, previous, fingerprint });
      const save = async (file: string) => {
        if (!(await optionalLstat(file)))
          await stageExclusive(
            publisher,
            file,
            (h) => h.writeFile(body),
            async (temp) => {
              if ((await readNoFollow(temp)) !== body)
                throw new Error("Incomplete Profile checkpoint.");
            },
          );
        if ((await readNoFollow(file)) !== body)
          throw new Error("Profile checkpoint changed.");
      };
      await save(`${key}-${sha256(body)}.recovery.json`);
      await save(journal);
      await check();
      for (const folder of folders) await ensureFolder(root, folder);
      for (const k of fields)
        if (before[k] !== after[k]) {
          await check();
          await replaceText(
            publisher,
            join(root, paths[k]),
            before[k],
            after[k],
          );
        }
      await confirm();
      if (!isDeepStrictEqual(await controls(root), after))
        throw new Error("Verify Profile publication.");
      await writeFileAtomically(state, encode(root, next), 0o600);
      if (
        !isDeepStrictEqual(await load(state, root, managed), next) ||
        (await readNoFollow(journal)) !== body
      )
        throw new Error("Profile state changed.");
      await unlink(journal);
    }
  }
  return {
    target,
    preview,
    sources,
    bindingEvidence: correctBinding ? paths.taskRegister : null,
    changes: updates,
    folders,
    gaps,
    resumed: !!saved,
    elapsedMs: Math.round(performance.now() - started),
  };
}

export async function localProfiles(
  config: AcademicConfig,
  code: string | undefined,
  preview: boolean,
) {
  const now = new Date();
  const active = config.semesters[config.activeSemester]?.modules ?? [];
  if (code && !active.includes(code))
    throw new Error("Select a configured active Module.");
  return withMorningIndex(
    await resolveStateRoot(config),
    now,
    false,
    async (index, directory) =>
      withPublisher(directory, async (publisher) => {
        const profiles = [];
        const gaps: string[] = [];
        for (const name of code ? [code] : active) {
          try {
            const result = await refreshProfile(
              config,
              name,
              now,
              [],
              index,
              directory,
              publisher,
              preview,
            );
            profiles.push(result);
            gaps.push(...result.gaps.map((g) => `${name} · ${g}`));
          } catch (error) {
            gaps.push(`${name} · ${reason(error)}`);
          }
        }
        return {
          schemaVersion: 1,
          preview,
          profiles,
          gaps,
          work: index.work,
          readerAttempts: [],
        };
      }),
    "filing",
  );
}
