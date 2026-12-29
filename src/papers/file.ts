import { realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import type { AcademicConfig, LocalConfig } from "../config/index.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { ensureCopy } from "../curation/apply.js";
import {
  type Publisher,
  replaceText,
  requireNoPendingExchange,
  saveNew,
  withPublisher,
} from "../curation/publication.js";
import { decode, digest } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow, readSafeFile } from "../mounted/read-safe-file.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  type MorningIndex,
  withMorningIndex,
} from "../routine/morning-index.js";
import { type Edition, latest, objectPath } from "./catalog.js";
import { planFinals } from "./finals.js";
import { verifyPaper } from "./mirror.js";

const recovery = z.strictObject({
  root: z.string(),
  date: z.iso.datetime(),
  index: digest,
  before: z.strictObject({ map: z.string(), register: z.string() }),
  digest,
});
const max = 32 * 1024 * 1024;
export type PapersOwner = AcademicConfig | LocalConfig;
async function fileModule(
  target: LocalConfig,
  config: NonNullable<LocalConfig["papers"]>,
  current: Edition,
  directory: string,
  index: MorningIndex,
  publish: Publisher,
  apply: boolean,
): Promise<Omit<Filing, "target" | "error">> {
  const resolve = async () => (await resolveTarget(target)).moduleRoot;
  const root = await resolve();
  const folder = join(root, artifactHomes.final);
  if ((await realpath(folder)) !== folder)
    throw new Error("Verify the flat Finals folder.");
  const read = (name: string) => readSafeFile(root, name.split("/"), name);
  const definition = await read(paths.definition);
  const checked = validateDefinition(
    definition,
    target.module,
    target.semester,
  );
  if (!checked.definition || checked.findings.some((f) => f.status !== "pass"))
    throw new Error("Check the Module Definition.");
  const stem = join(directory, `papers-${sha256(root)}`);
  const path = `${stem}.pending.json`;
  const saved = (await optionalLstat(path))
    ? decode(
        await readNoFollow(path, max),
        recovery,
        "pending paper publication",
      )
    : undefined;
  const edition = saved ? await latest(config, saved.index) : current;
  if (!edition || (saved && saved.index !== edition.digest))
    throw new Error("Restore the indexed paper edition before resuming.");
  const before = saved?.before ?? {
    map: await read(paths.sourceMap),
    register: await read(paths.curationRegister),
  };
  const date = saved?.date ?? new Date().toISOString();
  const shelf = config.root;
  const { copies, existing, held, matched, after } = await planFinals({
    definition,
    course: checked.definition,
    root,
    shelf,
    directory,
    index,
    edition,
    before,
    date,
  });
  const body = JSON.stringify({
    root,
    date,
    index: edition.digest,
    before,
    digest: sha256(JSON.stringify([definition, after, copies])),
  });
  if (saved && (!copies.length || JSON.stringify(saved) !== body))
    throw new Error("Reconcile the pending paper plan before continuing.");
  const changes = [
    [paths.sourceMap, before.map, after.map],
    [paths.curationRegister, before.register, after.register],
  ] as const;
  const confirm = async (done: boolean) => {
    if (
      (await resolve()) !== root ||
      (await realpath(folder)) !== folder ||
      (await read(paths.definition)) !== definition
    )
      throw new Error("Paper destination changed.");
    for (const [name, old, next] of changes) {
      const value = await read(name);
      if (value !== next && (done || value !== old))
        throw new Error(
          "Module records changed during filing. Retain the edit and inspect the paper journal.",
        );
    }
  };
  await confirm(false);
  if (!saved)
    for (const [name] of changes)
      await requireNoPendingExchange(join(root, name));
  if (copies.length && apply) {
    const guarded: Publisher = async () => {
      await confirm(false);
      return publish();
    };
    await saveNew(guarded, `${stem}-${sha256(body)}.recovery.json`, body);
    await saveNew(guarded, path, body);
    for (const { paper, destination } of copies)
      await ensureCopy(
        guarded,
        { root, course: { destination: shelf } },
        {
          relativePath: `objects/${paper.sha256}.pdf`,
          sha256: paper.sha256,
          bytes: paper.bytes,
        },
        destination,
      );
    for (const [name, old, next] of changes)
      if (old !== next) await replaceText(guarded, join(root, name), old, next);
    await confirm(true);
    for (const { paper, destination } of copies) {
      await verifyPaper(join(root, destination), paper);
      await verifyPaper(objectPath(shelf, paper.sha256), paper);
    }
    if ((await readNoFollow(path, max)) !== body)
      throw new Error("Preserve the changed paper journal.");
    await unlink(path);
  }
  const report = {
    held,
    existing,
    matched,
    additions: copies.map((c) => c.destination),
  };
  if (saved && edition.digest !== current.digest && apply) {
    const resumed = await fileModule(
      target,
      config,
      current,
      directory,
      index,
      publish,
      apply,
    );
    return {
      ...resumed,
      additions: [...report.additions, ...resumed.additions],
    };
  }
  return report;
}
export type Filing = {
  target: string;
  matched: number;
  additions: string[];
  existing: string[];
  held: { path: string; reason: string }[];
  error?: string;
};
export async function filePapers(
  owner: PapersOwner,
  state: string,
  edition: Edition,
  apply: boolean,
  only?: LocalConfig,
) {
  const papers = owner.papers;
  if (!papers) throw new Error("Configure the private paper mirror.");
  const targets = only
    ? [only]
    : "activeSemester" in owner
      ? (owner.semesters[owner.activeSemester]?.modules ?? []).map(
          (module) => ({ module, semester: owner.activeSemester }),
        )
      : [owner];
  if (!targets.length)
    throw new Error("Choose an active Module for paper filing.");
  return withMorningIndex(
    state,
    new Date(),
    false,
    async (index, directory) =>
      withPublisher(directory, async (publish) => {
        const results: Filing[] = [];
        for (const { semester, module } of targets) {
          const target = `${semester}/${module}`;
          try {
            const local =
              "activeSemester" in owner
                ? resolveConfiguredAuditTarget(owner, semester, module)
                : owner;
            results.push({
              target,
              ...(await fileModule(
                local,
                papers,
                edition,
                directory,
                index,
                publish,
                apply,
              )),
            });
          } catch (error) {
            results.push({
              target,
              matched: 0,
              existing: [],
              held: [],
              additions: [],
              error: reason(error),
            });
          }
        }
        return results;
      }),
    "filing",
  );
}
