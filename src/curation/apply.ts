import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  unlink,
} from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { type VerifiedSite, verifyBytes } from "../imports/observe.js";
import {
  decode,
  type Edition,
  editionKey,
  edition as editionSchema,
} from "../imports/records.js";
import { type Route, reason } from "../imports/targets.js";
import {
  readNoFollow,
  readSafeFile,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { publishCoursePage } from "./collection.js";
import type { WeeklyLessons } from "./gallery.js";
import { linkedPage } from "./page.js";
import { type Publisher, replaceText, stageExclusive } from "./publication.js";
import type { FilingReader } from "./reader.js";
import {
  checkDestination,
  components,
  type Resolution,
  record,
  refiledPlacement,
} from "./records.js";
import { relate, studyMap, unrelate } from "./relationships.js";
import {
  addResourceCategories,
  type ResourceAddition,
  resourceAddition,
} from "./resource-categories.js";
import { review, sameDecision, selectedDecision } from "./review.js";

export async function ensureCopy(
  publisher: Publisher,
  route: { root: string; course: { destination: string } },
  entry: Pick<Edition, "relativePath" | "sha256" | "bytes">,
  destination: string,
  page?: string,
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
    publisher,
    target,
    async (file) => {
      if (page !== undefined) return file.writeFile(page, "utf8");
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

export async function checkCopy(
  root: string,
  path: string,
  entry: Edition,
  index: MorningIndex,
) {
  components(path);
  await index.observe(
    `copy/3/${root}/${path}`,
    async () =>
      JSON.stringify([
        entry.sha256,
        entry.bytes,
        await fileStamp(root, path, true),
      ]),
    async () => {
      await verifyBytes(
        root,
        { ...entry, relativePath: path },
        "academic-copy",
      );
      return { digest: entry.sha256, value: null };
    },
  );
}

const controls = (root: string, path: string) =>
  readSafeFile(root, path.split("/"), path);
const change = z.strictObject({ before: z.string(), after: z.string() });
const categoryLimit = 18;
const pending = z.strictObject({
  site: z.string(),
  root: z.string(),
  definition: z.string(),
  resources: z
    .strictObject({
      before: z.string(),
      additions: z.array(resourceAddition).min(1).max(categoryLimit),
    })
    .optional(),
  reviewed: z.array(record.shape.edition).optional(),
  copies: z.array(
    z.strictObject({
      source: z.string(),
      fromPlacement: z.string().optional(),
      destination: z.string(),
      page: z.string().optional(),
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
      bytes: z.int().nonnegative(),
    }),
  ),
  map: change,
  register: change,
});
type Publication = z.infer<typeof pending>;

async function ordinaryDirectory(path: string) {
  if ((await realpath(path)) !== path || !(await lstat(path)).isDirectory())
    throw new Error("Verify the ordinary academic destination directory.");
}

async function ensureResourceDirectory(
  route: Route,
  name: string,
  expected: Set<string>,
) {
  const parent = join(route.root, artifactHomes.resource);
  const path = join(parent, name);
  await route.confirm();
  await ordinaryDirectory(parent);
  if (!(await optionalLstat(path)))
    await mkdir(path, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
  await ordinaryDirectory(path);
  if ((await readdir(path)).some((entry) => !expected.has(entry)))
    throw new Error(
      "Preserve existing contents in the proposed Resources category and review the filing.",
    );
  const directory = await open(
    parent,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

async function publish(
  publisher: Publisher,
  path: string,
  route: Route,
  plan: Publication,
) {
  const { root, course } = route;
  const currentDefinition = await controls(root, paths.definition);
  const beforeDefinition = plan.resources?.before ?? currentDefinition;
  const definition = addResourceCategories(
    beforeDefinition,
    plan.resources?.additions ?? [],
  );
  if (
    plan.site !== course.siteId ||
    plan.root !== root ||
    sha256(beforeDefinition) !== plan.definition ||
    (currentDefinition !== beforeDefinition && currentDefinition !== definition)
  )
    throw new Error(
      "Filing target changed. Reconcile the pending decision before continuing.",
    );
  const rows = moduleDecisions(plan.register.after);
  const prior = plan.copies.some((copy) => copy.fromPlacement)
    ? moduleDecisions(plan.register.before)
    : undefined;
  studyMap(plan.map.after);
  for (const [file, { before, after }] of [
    [paths.sourceMap, plan.map],
    [paths.curationRegister, plan.register],
  ] as const) {
    const current = await controls(root, file);
    if (current !== before && current !== after)
      throw new Error(
        `${file} was edited during filing. Preserve the edit and reconcile ${path}.`,
      );
  }
  await route.confirm();
  for (const { name, edition } of plan.resources?.additions ?? []) {
    const row = rows.get(edition);
    const home = `${artifactHomes.resource}/${name}`;
    const files = plan.copies.filter(
      (copy) => dirname(copy.destination) === home,
    );
    if (
      row?.siteId !== course.siteId ||
      row.kind !== "attachment" ||
      row.placement?.role !== "resource" ||
      !files.some(
        (copy) =>
          copy.destination === row.placement?.destination &&
          copy.sha256 === row.sha256,
      )
    )
      throw new Error(
        "Pending Resources category lacks its verified filing edition.",
      );
    await ensureResourceDirectory(
      route,
      name,
      new Set(files.map((copy) => basename(copy.destination))),
    );
  }
  for (const copy of plan.copies) {
    components(copy.source);
    const row = [...rows.values()].find(
      (row) =>
        row.siteId === course.siteId &&
        row.placement?.destination === copy.destination &&
        (!copy.fromPlacement ||
          prior?.get(row.edition)?.placement?.destination ===
            copy.fromPlacement) &&
        (row.pageSha256 ?? row.sha256) === copy.sha256,
    );
    if (
      !row ||
      (row.kind !== "attachment") !== (copy.page !== undefined) ||
      extname(copy.source).toLowerCase() !== extname(copy.destination)
    )
      throw new Error("Pending copy does not match the recorded material.");
    checkDestination(
      copy.destination,
      basename(root),
      definition,
      row.placement,
    );
    if (copy.page !== undefined && sha256(copy.page) !== row.pageSha256)
      throw new Error("Check the pending page digest before resuming.");
    let copyRoute = { root, course };
    if (copy.fromPlacement) {
      const old = prior?.get(row.edition);
      if (
        old?.placement?.destination !== copy.fromPlacement ||
        copy.fromPlacement !== copy.source ||
        old.sha256 !== copy.sha256 ||
        old.local
      )
        throw new Error(
          "Pending refile does not match its previous attachment.",
        );
      await verifyBytes(
        root,
        { ...copy, relativePath: copy.source },
        "academic-copy",
      );
      copyRoute = { root, course: { ...course, destination: root } };
    }
    await ensureCopy(
      publisher,
      copyRoute,
      {
        ...row,
        sha256: copy.sha256,
        relativePath: copy.source,
        bytes: copy.bytes,
      },
      copy.destination,
      copy.page,
    );
  }
  await route.confirm();
  if (plan.resources) {
    await replaceText(
      publisher,
      join(root, paths.definition),
      beforeDefinition,
      definition,
    );
    if ((await controls(root, paths.definition)) !== definition)
      throw new Error(
        "Check the Resources categories in the Module Definition before retrying.",
      );
  }
  for (const [file, { before, after }] of [
    [paths.sourceMap, plan.map],
    [paths.curationRegister, plan.register],
  ] as const) {
    if (before !== after)
      await replaceText(publisher, join(root, file), before, after);
    if ((await controls(root, file)) !== after)
      throw new Error(`Check changed ${file} before retrying.`);
  }
  await unlink(path);
}

async function archivedAttachment(route: Route, choice: Resolution) {
  const ref = choice.archive;
  if (!ref || route.course.siteId !== ref.siteId)
    throw new Error("Check the retained site and receipt.");
  const raw = await readNoFollow(
    await resolveSafeFile(
      route.course.destination,
      ["Source editions", ref.sourceIdentity, `${ref.receipt}.json`],
      "Retained attachment receipt",
    ),
    65536,
  );
  const journal = decode(
    raw,
    z.object({
      schemaVersion: z.literal(2),
      kind: z.literal("attachment"),
      sourceIdentity: z.literal(ref.sourceIdentity),
      sha256: z.string(),
      relativePath: z.string(),
      bytes: z.number(),
      version: z.string().nullable(),
    }),
    "retained attachment receipt",
  );
  const { sourceIdentity, sha256: digest, relativePath, bytes, kind } = journal;
  const row = editionSchema.parse({
    kind,
    sourceIdentity,
    relativePath,
    bytes,
    sha256: digest,
    version: journal.version ?? digest,
  });
  if (
    sha256(raw) !== ref.receipt ||
    editionKey(ref.siteId, row) !== choice.edition
  )
    throw new Error(
      "Retained receipt and decision disagree. Check both digests.",
    );
  return row;
}

export type ReviewStatus =
  "planned" | "applied" | "matched" | "disputed" | "interrupted";

export async function reconcile(
  site: VerifiedSite,
  index: MorningIndex,
  directory: string,
  publisher: Publisher,
  now: Date,
  preview: boolean,
  overrides: Map<string, Resolution>,
  reviewed: Map<string, ReviewStatus>,
  reader: FilingReader,
  lessons: WeeklyLessons = new Map(),
) {
  const { route, attemptId } = site;
  const { root, course } = route;
  const refiled: { edition: string; from: string; to: string }[] = [];
  const pendingPath = join(directory, `${course.siteId}.pending.json`);
  const resumed = !!(await optionalLstat(pendingPath));
  if (resumed) {
    const plan = decode(
      await readNoFollow(pendingPath, 64 * 1024 * 1024),
      pending,
      "pending filing",
    );
    const decisions = moduleDecisions(plan.register.after);
    if (
      plan.site === course.siteId &&
      plan.root === root &&
      plan.reviewed?.length
    ) {
      for (const edition of plan.reviewed) {
        const row = decisions.get(edition);
        const requested = overrides.get(edition);
        if (row?.siteId === course.siteId && requested)
          reviewed.set(
            edition,
            sameDecision(row, requested) ? "interrupted" : "disputed",
          );
      }
    }
    if (preview)
      throw new Error("Interrupted filing. Run without --preview to resume.");
    await publish(publisher, pendingPath, route, plan);
    for (const [edition, row] of moduleDecisions(plan.register.before)) {
      const from = row.placement?.destination;
      const to = decisions.get(edition)?.placement?.destination;
      if (from && to && from !== to) refiled.push({ edition, from, to });
    }
    for (const [edition, status] of reviewed)
      if (status === "interrupted") reviewed.set(edition, "applied");
  }
  const definition = await controls(root, paths.definition);
  const before = await controls(root, paths.curationRegister);
  const prior = moduleDecisions(before);
  const original = await controls(root, paths.sourceMap);
  let map = studyMap(original);
  const normalized = JSON.stringify(map);
  const entries = [...site.entries];
  const listed = new Set(entries.map((e) => editionKey(course.siteId, e)));
  const archives = new Map<string, Resolution>();
  for (const row of [...prior.values(), ...overrides.values()]) {
    if (row.archive?.siteId === course.siteId && !listed.has(row.edition)) {
      const retained = archives.get(row.edition);
      if (!retained?.placement) archives.set(row.edition, row);
    }
  }
  const {
    choices,
    proposedCategories,
    pending: issues,
    runs,
  } = await review(site, map, definition, prior, overrides, directory, reader);
  for (const { edition } of issues)
    if (overrides.has(edition)) reviewed.set(edition, "disputed");
  for (const row of archives.values()) {
    try {
      const previous = prior.get(row.edition);
      if (row.replaces && !previous)
        throw new Error("Check the previous placement before refiling.");
      const entry = await archivedAttachment(route, row);
      if (!previous) await verifyBytes(course.destination, entry);
      entries.push(entry);
      const choice =
        selectedDecision(previous, overrides.get(row.edition)) ?? row;
      choices.set(row.edition, choice);
    } catch (error) {
      if (overrides.has(row.edition)) reviewed.set(row.edition, "disputed");
      issues.push({
        edition: row.edition,
        path: "Retained attachment",
        reason: reason(error),
      });
    }
  }
  const surviving = new Set<string>();
  for (const row of prior.values()) {
    if (
      row.siteId !== course.siteId ||
      !row.placement ||
      listed.has(row.edition) ||
      archives.has(row.edition)
    )
      continue;
    const { destination } = row.placement;
    try {
      const local = await optionalLstat(join(root, destination));
      if (local) {
        surviving.add(row.edition);
        entries.push({ ...row, bytes: local.size });
      } else {
        const source = await resolveSafeFile(
          course.destination,
          row.relativePath.split("/"),
          "Earlier source",
        );
        const entry = { ...row, bytes: (await lstat(source)).size };
        await verifyBytes(course.destination, entry);
        entries.push(entry);
      }
      choices.set(
        row.edition,
        selectedDecision(row, overrides.get(row.edition)) ?? row,
      );
    } catch {
      if (overrides.has(row.edition)) reviewed.set(row.edition, "disputed");
      issues.push({
        edition: row.edition,
        path: destination,
        reason: `Restore the earlier edition from private storage. Missing or changed original ${row.relativePath} (SHA-256 ${row.sha256}).`,
      });
    }
  }
  const copies: Publication["copies"] = [];
  const appended: string[] = [];
  const notices: {
    edition: string;
    path: string;
    summary: string;
    active: boolean;
  }[] = [];
  const files: string[] = [];
  const claimed = new Map<string, string>();
  const proposals: Resolution[] = [];
  const categories = new Map<string, ResourceAddition>();
  let nextDefinition = definition;
  const images = new Map<string, string>();
  const owners = new Map<string, number>();
  for (const { placement } of prior.values())
    if (placement)
      owners.set(
        placement.destination,
        (owners.get(placement.destination) ?? 0) + 1,
      );
  for (const entry of entries.toSorted(
    (a, b) => Number(a.kind !== "attachment") - Number(b.kind !== "attachment"),
  )) {
    const edition = editionKey(course.siteId, entry);
    const choice = choices.get(edition);
    if (!choice) continue;
    const requested = overrides.get(edition);
    let fromPlacement: string | undefined;
    try {
      const { decision, placement, evidence } = choice;
      const previous = prior.get(edition);
      const kept = surviving.has(edition);
      const refile = choice.replaces &&
        placement && {
          from: choice.replaces,
          sha256: entry.sha256,
          placement,
          evidence,
        };
      if (refile) {
        if (await optionalLstat(join(root, refile.from))) {
          await checkCopy(root, refile.from, entry, index).catch(() => {
            throw new Error(
              `${refile.from} differs from the recorded bytes. Preserve the local edit before refiling.`,
            );
          });
          fromPlacement = refile.from;
        } else if (kept) {
          throw new Error(
            "Earlier copy moved during verification. Retry filing.",
          );
        } else {
          await verifyBytes(course.destination, entry);
        }
      }
      const page =
        !kept && entry.kind !== "attachment" && placement
          ? await linkedPage(
              course.destination,
              entry,
              placement.destination,
              images,
            )
          : undefined;
      const output = page
        ? { ...entry, sha256: page.digest, bytes: page.size }
        : kept && previous?.pageSha256
          ? { ...entry, sha256: previous.pageSha256 }
          : entry;
      if (previous?.pageSha256 && previous.pageSha256 !== output.sha256)
        throw new Error(
          "The page's local figure paths changed. Check the current page before relinking it.",
        );
      const row = refile
        ? refiledPlacement(previous, refile)
        : previous?.placement
          ? previous
          : record.parse({
              schema_version: 4,
              pageSha256: page?.digest,
              siteId: course.siteId,
              attempt: listed.has(edition) ? attemptId : null,
              archive: listed.has(edition) ? undefined : choice.archive,
              sourceIdentity: entry.sourceIdentity,
              version: entry.version,
              kind: entry.kind,
              relativePath: entry.relativePath,
              sha256: entry.sha256,
              timestamp: now.toISOString(),
              edition,
              decision,
              placement,
              evidence,
            });
      let repair = false;
      let addition: ResourceAddition | undefined;
      let candidateDefinition = nextDefinition;
      if (placement) {
        const { destination } = placement;
        const category = proposedCategories.get(edition);
        if (
          category &&
          dirname(destination) !== `${artifactHomes.resource}/${category}`
        )
          throw new Error(
            "The proposed Resources category must own the destination.",
          );
        if (category && !categories.has(category)) {
          if (categories.size >= categoryLimit)
            throw new Error(
              "Retry this Resources category on the next filing run.",
            );
          addition = resourceAddition.parse({
            name: category,
            edition,
            checkedAt: now.toISOString().slice(0, 10),
          });
          candidateDefinition = addResourceCategories(nextDefinition, [
            addition,
          ]);
        }
        checkDestination(
          destination,
          basename(root),
          candidateDefinition,
          previous?.placement,
        );
        const parent = dirname(join(root, destination));
        if (
          category &&
          dirname(destination) === `${artifactHomes.resource}/${category}`
        ) {
          await ordinaryDirectory(dirname(parent));
          if (await optionalLstat(parent))
            throw new Error(
              "Verify the occupied, undeclared Resources category before filing.",
            );
        } else await ordinaryDirectory(parent);
        if (extname(entry.relativePath).toLowerCase() !== extname(destination))
          throw new Error("Attachment extension mismatch.");
        const key = destination.normalize("NFKC").toLowerCase();
        const occupied = claimed.get(key);
        if (occupied && occupied !== output.sha256)
          throw new Error(
            "Two releases need distinct names. Confirm the edition label.",
          );
        const exists = await optionalLstat(join(root, destination));
        if (exists?.isSymbolicLink())
          throw new Error(
            `${destination} is a symbolic link. Preserve it and check the edition.`,
          );
        if (kept && !exists && !refile)
          throw new Error("Copy moved during verification. Retry filing.");
        if (exists)
          await checkCopy(root, destination, output, index).catch(() => {
            throw new Error(
              `${destination} has different bytes or a local edit. Keep it and check the edition.`,
            );
          });
        if (refile && previous?.placement) {
          const nextMap = structuredClone(map);
          relate(nextMap, placement);
          const remaining = (owners.get(refile.from) ?? 1) - 1;
          if (!remaining) unrelate(nextMap, previous.placement);
          owners.set(refile.from, remaining);
          map = nextMap;
        } else {
          repair = relate(map, placement) || !exists;
        }
        if (!exists && !occupied)
          copies.push({
            destination,
            source: fromPlacement ?? entry.relativePath,
            fromPlacement,
            sha256: output.sha256,
            bytes: output.bytes,
            page: page?.text,
          });
        if (!previous?.placement || refile)
          owners.set(destination, (owners.get(destination) ?? 0) + 1);
        claimed.set(key, output.sha256);
        if (entry.kind === "attachment")
          images.set(entry.relativePath, destination);
        files.push(destination);
      }
      if (addition) {
        categories.set(addition.name, addition);
        nextDefinition = candidateDefinition;
      }
      const append = refile || !previous || (!previous.placement && placement);
      if (append) {
        appended.push(
          JSON.stringify(
            refile
              ? {
                  schema_version: 4,
                  edition,
                  timestamp: now.toISOString(),
                  refile,
                }
              : row,
          ),
        );
        if (refile)
          refiled.push({
            edition,
            from: refile.from,
            to: refile.placement.destination,
          });
        proposals.push(choice);
        if (decision === "notice")
          notices.push({
            edition,
            path: entry.relativePath,
            summary: evidence,
            active: route.active,
          });
      }
      if (requested) {
        const accepted = append ? row : previous;
        reviewed.set(
          edition,
          !accepted || !sameDecision(accepted, requested)
            ? "disputed"
            : append || repair
              ? "interrupted"
              : "matched",
        );
      }
    } catch (error) {
      if (choice.replaces) {
        const priorChoice = prior.get(edition);
        if (priorChoice) choices.set(edition, priorChoice);
        if (fromPlacement) {
          images.set(entry.relativePath, fromPlacement);
          files.push(fromPlacement);
        }
      }
      if (requested) reviewed.set(edition, "disputed");
      issues.push({ edition, path: entry.relativePath, reason: reason(error) });
    }
  }
  const changedMap = normalized !== JSON.stringify(map);
  const changed = copies.length > 0 || appended.length > 0 || changedMap;
  if (changed) {
    const plan = {
      site: course.siteId,
      root,
      definition: sha256(definition),
      ...(categories.size
        ? {
            resources: {
              before: definition,
              additions: [...categories.values()],
            },
          }
        : {}),
      reviewed: [...reviewed].flatMap(([edition, status]) =>
        status === "interrupted" ? [edition] : [],
      ),
      copies,
      map: {
        before: original,
        after: changedMap ? `${JSON.stringify(map, null, 2)}\n` : original,
      },
      register: {
        before,
        after: appended.length
          ? before +
            (before && !before.endsWith("\n") ? "\n" : "") +
            appended.join("\n") +
            "\n"
          : before,
      },
    };
    moduleDecisions(plan.register.after);
    studyMap(plan.map.after);
    await route.confirm();
    if (!preview) {
      const payload = JSON.stringify(plan);
      await stageExclusive(
        publisher,
        pendingPath,
        (file) => file.writeFile(payload),
        async (temp) => {
          if ((await readNoFollow(temp)) !== payload)
            throw new Error("Incomplete filing checkpoint.");
        },
      );
      await publish(publisher, pendingPath, route, plan);
    }
  }
  for (const [edition, status] of reviewed)
    if (status === "interrupted")
      reviewed.set(edition, preview ? "planned" : "applied");
  const page = await publishCoursePage(
    site,
    choices,
    files,
    lessons,
    definition,
    publisher,
    preview,
  ).catch((error) => {
    issues.push({
      edition: course.siteId,
      path: "NTULearn overview",
      reason: reason(error),
    });
  });
  for (const path of page?.missing ?? [])
    issues.push({
      edition: course.siteId,
      path,
      reason:
        "Cannot verify a previously indexed lesson. Check the local copy and retry the gallery.",
    });
  const overview = page && { name: page.name, changed: page.changed };
  return {
    key: course.key,
    target: route.target,
    overview,
    retained: [...archives.keys()].filter((id) => choices.has(id)),
    resumed,
    changed: changed || overview?.changed === true,
    changedMap,
    recorded: appended.length,
    refiled,
    placed: copies.map((c) => c.destination),
    files,
    notices,
    issues,
    runs,
    ...(preview ? { proposals } : {}),
  };
}
