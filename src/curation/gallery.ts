import { createHash, randomUUID } from "node:crypto";
import { type BigIntStats, constants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { galleryRoot, galleryWeekPaths } from "../contract/media-gallery.js";
import { independentFile, readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  checkIllustrations,
  lessonFields,
  restoreAttachment,
  restoreCrops,
  sha,
  sha256,
  sourcePath,
} from "./gallery-lesson.js";
import {
  finishExchange,
  type Publisher,
  replaceText,
  stageExclusive,
} from "./publication.js";

const textLimit = 16 * 1024 * 1024;
const identity = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => value.trim() === value && !/\p{C}/u.test(value));
const week = z.number().int().min(1).max(galleryWeekPaths.length);
const date = z.iso.date();
const purpose = z
  .string()
  .max(100)
  .regex(
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’(),+_.-]*[\p{L}\p{M}\p{N})]$|^[\p{L}\p{N}]$/u,
  )
  .refine((value) => Buffer.byteLength(value) <= 150);
const recording = z
  .object({
    id: identity,
    title: z.string(),
    date: date.nullable(),
    dateBasis: z.literal("teaching-monday").optional(),
    week: week.nullable(),
    purpose: purpose.nullable(),
    videoPath: z.string(),
    videoSha256: sha,
    textPath: z.string(),
    textSha256: sha,
    notes: z.string(),
  })
  .and(lessonFields);
const manifestSchema = z.object({
  siteId: sha,
  status: z.enum(["complete", "partial", "failed", "refused"]),
  recordings: z.array(z.unknown()),
  errors: z.array(z.string()),
});
const reservation = z.object({
  key: sha,
  title: z.string().min(1).max(240),
  date,
  week,
  purpose,
  part: z.number().int().min(1).max(9999),
  video: sha,
  videoPath: z.string(),
  videoIdentity: z.string(),
  digest: sha.nullable(),
  pending: sha.nullable(),
  lesson: z.object({ source: sha, legacy: z.boolean() }).optional(),
});
const stateSchema = z.object({
  version: z.literal(1),
  reservations: z.array(reservation),
});
type Reservation = z.infer<typeof reservation>;
type Recording = z.infer<typeof recording>;
type GalleryInput = {
  weeklyManifest?: string;
  publisher: Publisher;
  moduleRoot: string;
  code: string;
  siteRoot: string;
  siteId: string;
  stateRoot: string;
  preview: boolean;
  confirm?: () => Promise<void>;
};
export type LessonLinks = {
  video: string;
  text: string | null;
  topic: string | undefined;
  estimated: boolean;
};
export type WeeklyLessons = Map<string, LessonLinks | null>;

export type GalleryResult = {
  status: string;
  files: string[];
  changed: number;
  issues: string[];
};

async function ordinaryDirectory(
  path: string,
  create: boolean,
  preview: boolean,
) {
  let info = await optionalLstat(path);
  if (!info && create) {
    if (preview) return;
    await mkdir(path, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    info = await lstat(path);
  }
  if (!info?.isDirectory() || (await realpath(path)) !== path)
    throw new Error(`Expected an ordinary directory at ${path}.`);
}

function fingerprint(info: BigIntStats) {
  if (!info.isFile() || info.nlink !== 1n || info.size === 0n)
    throw new Error("Expected nonempty independent recording bytes.");
  return [
    info.dev,
    info.ino,
    info.size,
    info.mtimeNs,
    info.ctimeNs,
    info.birthtimeNs,
  ].join(":");
}

async function verifyVideo(root: string, item: Recording, prior?: Reservation) {
  const path = await sourcePath(root, item.videoPath);
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const current = fingerprint(await handle.stat({ bigint: true }));
    if (
      prior?.video !== item.videoSha256 ||
      prior.videoPath !== path ||
      prior.videoIdentity !== current
    ) {
      const hash = createHash("sha256");
      for await (const chunk of handle.createReadStream({ autoClose: false }))
        hash.update(chunk);
      if (hash.digest("hex") !== item.videoSha256)
        throw new Error("Video digest mismatch.");
    }
    if (
      fingerprint(await lstat(path, { bigint: true })) !== current ||
      (await realpath(path)) !== path
    )
      throw new Error("Video changed during verification.");
    return current;
  } finally {
    await handle.close();
  }
}

async function transcript(root: string, file: string, digest: string) {
  const path = await sourcePath(root, file);
  const info = await lstat(path);
  if (!info.isFile() || info.nlink !== 1)
    throw new Error("Transcript source must be an independent file.");
  const raw = await readNoFollow(path, textLimit);
  if (sha256(raw) !== digest || (await realpath(path)) !== path)
    throw new Error("Transcript digest mismatch.");
  const body = raw.replace(/^\uFEFF/u, "").trim();
  if (!body || /\p{Cc}/u.test(body.replace(/[\t\r\n]/gu, "")))
    throw new Error("Transcript must contain readable text.");
  return body;
}

function location(
  code: string,
  row: Reservation,
  format = row.lesson ? "md" : "txt",
) {
  const name = row.part === 1 ? row.purpose : `${row.purpose} Part ${row.part}`;
  return `${galleryWeekPaths[row.week - 1]}/${code}-${row.date}-${name}.${format}`;
}

function filenameKey(path: string) {
  return path.normalize("NFD").toLowerCase();
}

export async function readGalleryState(path: string, code: string) {
  const info = await optionalLstat(path);
  const rows = new Map<string, Reservation>();
  if (!info) return rows;
  if (!info.isFile() || info.nlink !== 1)
    throw new Error("Invalid Media Gallery reservation file.");
  const state = stateSchema.parse(
    JSON.parse(await readNoFollow(path, textLimit)),
  );
  const paths = new Set<string>();
  for (const row of state.reservations) {
    const key = filenameKey(location(code, row, "txt"));
    if (rows.has(row.key) || paths.has(key))
      throw new Error("Conflicting Media Gallery reservations.");
    rows.set(row.key, row);
    paths.add(key);
  }
  return rows;
}

async function writeState(path: string, rows: Map<string, Reservation>) {
  const staged = `${path}-${randomUUID()}.tmp`;
  const file = await open(staged, "wx", 0o600);
  try {
    try {
      await file.writeFile(
        JSON.stringify({ version: 1, reservations: [...rows.values()] }),
      );
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(staged, path);
  } finally {
    await rm(staged, { force: true });
  }
}

async function reserve(
  input: GalleryInput,
  rows: Map<string, Reservation>,
  row: Reservation,
) {
  const paths = new Set(
    [...rows.values()].map((entry) =>
      filenameKey(location(input.code, entry, "txt")),
    ),
  );
  for (let part = 1; part <= 9999; part++) {
    const candidate = { ...row, part };
    const path = location(input.code, candidate, "txt");
    if (
      !paths.has(filenameKey(path)) &&
      !(await optionalLstat(join(input.moduleRoot, path))) &&
      !(await optionalLstat(
        join(input.moduleRoot, location(input.code, candidate, "md")),
      ))
    )
      return candidate;
  }
  throw new Error("No available transcript filename for this session.");
}

async function currentText(path: string) {
  const info = await optionalLstat(path);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) await independentFile(path);
  return readNoFollow(path, textLimit + 16384);
}

function firstTopic(lesson: string | null) {
  if (!lesson) return;
  for (const [, title] of lesson.matchAll(/^##[ \t](.{1,120})/gmu))
    if (title && /\p{L}/u.test(title)) return title.trim();
}

async function fileRecording(
  input: GalleryInput,
  item: Recording,
  rows: Map<string, Reservation>,
  statePath: string,
  unavailableWeeks: ReadonlySet<string>,
  planned: ReadonlySet<string>,
) {
  if (item.date === null || item.week === null || item.purpose === null)
    throw new Error(
      "Session date, instructional week and purpose need evidence.",
    );
  if (item.dateBasis && new Date(item.date).getUTCDay() !== 1)
    throw new Error("A teaching-week date must be a Monday.");
  const key = sha256(JSON.stringify([input.siteId, item.id]));
  const prior = rows.get(key);
  const weekPath = galleryWeekPaths[(prior?.week ?? item.week) - 1];
  if (!weekPath || unavailableWeeks.has(weekPath))
    throw new Error("The recording’s week folder is unavailable.");
  if (prior && (prior.date !== item.date || prior.week !== item.week))
    throw new Error(
      "Session date or week changed. Verify placement before moving the existing transcript.",
    );

  const body = await transcript(input.siteRoot, item.textPath, item.textSha256);
  const lesson =
    item.markdownPath === undefined
      ? null
      : await transcript(
          input.siteRoot,
          item.markdownPath,
          item.markdownSha256,
        );
  if (lesson !== null) checkIllustrations(lesson, item.assets ?? []);
  if (prior?.lesson && (!lesson || prior.video !== item.videoSha256)) {
    throw new Error(
      "The filed lesson is frozen. Keep the original video and Markdown or review a new recording.",
    );
  }
  const duplicate = [...rows.values()].find(
    (row) => row.key !== key && row.video === item.videoSha256,
  );
  if (duplicate) {
    if (prior)
      throw new Error(
        "Replacement matches another filed recording. Verify both transcript placements.",
      );
    if (duplicate.date !== item.date || duplicate.week !== item.week)
      throw new Error("Duplicate video has conflicting session date or week.");
    if (Boolean(duplicate.lesson) !== (lesson !== null))
      throw new Error("Duplicate recording has a different lesson format.");
  }
  const videoIdentity = await verifyVideo(
    input.siteRoot,
    item,
    prior ?? duplicate,
  );
  const row =
    prior ??
    duplicate ??
    (await reserve(input, rows, {
      key,
      title:
        item.title
          .replace(/https?:\/\/\S+/giu, "")
          .replace(/[\s\p{C}]+/gu, " ")
          .trim()
          .slice(0, 240) || item.purpose,
      date: item.date,
      week: item.week,
      purpose: item.purpose,
      part: 1,
      video: item.videoSha256,
      videoPath: item.videoPath,
      videoIdentity,
      digest: null,
      pending: null,
    }));
  const path = location(input.code, row, lesson === null ? "txt" : "md");
  const target = join(input.moduleRoot, path);
  const before = await currentText(target);
  const current = before === null ? null : sha256(before);
  const when = item.dateBasis
    ? `${row.date} (teaching-week Monday, recording date unknown)`
    : `${row.date} (Singapore)`;
  const purpose = row.purpose + (row.part > 1 ? ` Part ${row.part}` : "");
  const localText = (video: string) =>
    [
      `${input.code} | ${when} | ${purpose}`,
      `Recording: ${row.title} [${row.key.slice(0, 16)}]`,
      `Video: ${pathToFileURL(video).href}`,
      `Mac video path: ${video}`,
      "",
      body,
      "",
    ].join("\n");
  const savedVideo = duplicate?.videoPath ?? item.videoPath;
  const plain = localText(savedVideo);
  const legacy = row.lesson?.legacy ?? row.digest === sha256(plain);
  const source = sha256(
    JSON.stringify([item.markdownSha256, item.textSha256, item.dateBasis]),
  );
  const textName = basename(location(input.code, row, "txt"));
  const words = (legacy ? "./" : "./assets/") + encodeURIComponent(textName);
  const updated =
    lesson === null
      ? plain
      : [
          `# ${input.code} · ${purpose}`,
          "",
          `Week ${row.week} · ${when}`,
          "",
          `[Play recording](<${pathToFileURL(savedVideo).href}>) · [Plain text](<${words}>)`,
          "",
          lesson,
          "",
        ].join("\n");
  const digest = sha256(updated);
  const links = {
    video: pathToFileURL(item.videoPath).href,
    text:
      lesson === null
        ? null
        : join(dirname(path), legacy ? "" : "assets", textName),
    topic: firstTopic(lesson),
    estimated: item.dateBasis === "teaching-monday",
  };
  if (duplicate) {
    const plannedCopy = input.preview && planned.has(path);
    if (
      duplicate.pending !== null ||
      digest !== duplicate.digest ||
      (!plannedCopy && current !== digest) ||
      (duplicate.lesson && duplicate.lesson.source !== source) ||
      (await realpath(savedVideo)) !== savedVideo ||
      fingerprint(await lstat(savedVideo, { bigint: true })) !==
        duplicate.videoIdentity
    )
      throw new Error(
        "Duplicate recording’s existing transcript or video needs reconciliation.",
      );
    if (links.text && !plannedCopy) {
      const assets = join(dirname(target), "assets");
      await ordinaryDirectory(assets, false, input.preview);
      if (
        (await restoreAttachment(
          input.publisher,
          join(input.moduleRoot, links.text),
          Buffer.from(plain),
          true,
        )) ||
        (await restoreCrops(
          { ...input, preview: true },
          assets,
          item.assets ?? [],
        ))
      )
        throw new Error(
          "Restore missing attachments from the original recording.",
        );
    }
    return { path, changed: false, links };
  }
  if (
    current !== null &&
    ((lesson !== null && !row.lesson) ||
      (current !== row.digest && current !== row.pending))
  ) {
    if (!prior || !before?.trim() || (lesson !== null && !row.lesson))
      throw new Error(
        "A local document already owns the lesson path. Review its contents.",
      );
    return {
      path,
      changed: false,
      issue:
        "Preserved the edited transcript. Compare local edits with the producer text.",
    };
  }
  if (row.lesson && row.lesson.source !== source) {
    const issue =
      "The published lesson is frozen. Review the changed source separately.";
    if (before === null) throw new Error(issue);
    return { path, changed: false, issue };
  }
  const write = current !== digest;
  const media = {
    ...(lesson !== null ? { lesson: { source, legacy } } : {}),
    video: item.videoSha256,
    videoPath: item.videoPath,
    videoIdentity,
  };
  const next = { ...row, ...media, digest, pending: null };
  let repaired = false;
  if (!input.preview) await input.confirm?.();
  if (lesson !== null) {
    const folder = dirname(target);
    const assets = join(folder, "assets");
    await ordinaryDirectory(assets, true, input.preview);
    repaired = await restoreCrops(input, assets, item.assets ?? []);
    const textPath = join(legacy ? folder : assets, textName);
    if (
      row.lesson &&
      row.videoPath !== item.videoPath &&
      (await currentText(textPath)) === localText(row.videoPath)
    ) {
      if (!input.preview)
        await replaceText(
          input.publisher,
          textPath,
          localText(row.videoPath),
          plain,
        );
      repaired = true;
    } else if (
      await restoreAttachment(
        input.publisher,
        textPath,
        Buffer.from(plain),
        input.preview,
      )
    )
      repaired = true;
    else if (
      row.lesson &&
      row.videoPath !== item.videoPath &&
      (await finishExchange(
        textPath,
        plain,
        (old) => old === localText(row.videoPath),
        input.preview,
      ))
    )
      repaired = true;
  }
  if (
    before !== null &&
    row.pending === current &&
    (await finishExchange(
      target,
      before,
      (old) => sha256(old) === row.digest,
      input.preview,
    ))
  )
    repaired = true;
  if (write && !input.preview) {
    rows.set(key, { ...row, ...media, digest: current, pending: digest });
    await writeState(statePath, rows);
    if (before === null) {
      await stageExclusive(
        input.publisher,
        target,
        (file) => file.writeFile(updated),
        async (temp) => {
          if ((await readNoFollow(temp, textLimit + 16384)) !== updated)
            throw new Error("Incomplete transcript publication.");
        },
      );
    } else {
      await replaceText(input.publisher, target, before, updated);
    }
    if ((await currentText(target)) !== updated)
      throw new Error("Gallery transcript changed during publication.");
  }
  rows.set(key, next);
  if (!input.preview && JSON.stringify(prior) !== JSON.stringify(next)) {
    await input.confirm?.();
    await writeState(statePath, rows);
  }
  return {
    path,
    changed: write || repaired,
    links,
  };
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function verifiedFiling(
  binding: { siteId: string; root: string; code: string },
  siteRoot: string,
  directory: string,
  check: {
    videoSha256: string;
    lessonSha256: string;
    lessonPath: string;
    textSha256: string;
  },
) {
  const raw = await transcriptManifest(siteRoot);
  const manifest = manifestSchema.parse(JSON.parse(raw));
  const matches = manifest.recordings.flatMap((value) => {
    const parsed = recording.safeParse(value);
    return parsed.success && parsed.data.videoSha256 === check.videoSha256
      ? [parsed.data]
      : [];
  });
  const item = matches[0];
  if (
    manifest.siteId !== binding.siteId ||
    (manifest.status !== "complete" && manifest.status !== "partial") ||
    matches.length !== 1 ||
    !item ||
    item.markdownPath !== join(siteRoot, check.lessonPath) ||
    item.markdownSha256 !== check.lessonSha256 ||
    item.textSha256 !== check.textSha256 ||
    item.textPath !==
      join(siteRoot, "Recordings", check.videoSha256, `${check.textSha256}.txt`)
  )
    throw new Error("No unique matching lesson.");
  const rows = await readGalleryState(
    join(directory, sha256(binding.root), "recordings.json"),
    binding.code,
  );
  const row = rows.get(sha256(JSON.stringify([binding.siteId, item.id])));
  if (
    !row?.digest ||
    row.pending ||
    row.video !== item.videoSha256 ||
    row.week !== item.week ||
    row.lesson?.source !==
      sha256(
        JSON.stringify([item.markdownSha256, item.textSha256, item.dateBasis]),
      )
  )
    throw new Error("Wait for the verified lesson to be filed.");
  await verifyVideo(siteRoot, item, row);
  await transcript(siteRoot, item.textPath, item.textSha256);
  await transcript(siteRoot, item.markdownPath, item.markdownSha256);
  const path = location(binding.code, row);
  await transcript(binding.root, join(binding.root, path), row.digest);
  return { path, week: row.week };
}

async function transcriptManifest(root: string) {
  const file = await sourcePath(root, join(root, "recordings.json"));
  await independentFile(file);
  return readNoFollow(file, textLimit);
}

export async function fileGallery(input: GalleryInput) {
  const lessons: WeeklyLessons = new Map();
  const report = await collectGallery(input, lessons);
  return { report: { ...report, files: [...lessons.keys()] }, lessons };
}

async function collectGallery(input: GalleryInput, lessons: WeeklyLessons) {
  const result: Omit<GalleryResult, "files"> = {
    status: "absent",
    changed: 0,
    issues: [],
  };
  try {
    await input.confirm?.();
    await ordinaryDirectory(input.moduleRoot, false, input.preview);
    await ordinaryDirectory(
      join(input.moduleRoot, galleryRoot),
      true,
      input.preview,
    );
    const unavailableWeeks = new Set<string>();
    for (const weekPath of galleryWeekPaths) {
      try {
        await ordinaryDirectory(
          join(input.moduleRoot, weekPath),
          true,
          input.preview,
        );
      } catch (error) {
        unavailableWeeks.add(weekPath);
        result.issues.push(reason(error));
      }
    }

    await ordinaryDirectory(input.siteRoot, false, input.preview);
    const path = join(input.siteRoot, "recordings.json");
    let raw = input.weeklyManifest;
    if (raw === undefined) {
      const info = await optionalLstat(path);
      if (!info) {
        if (result.issues.length) result.status = "partial";
        return result;
      }
      if (!info.isFile() || info.nlink !== 1 || (await realpath(path)) !== path)
        throw new Error(
          "Expected an ordinary recordings.json inside this site.",
        );
      raw = await readNoFollow(path, textLimit);
    }
    const manifest = manifestSchema.parse(JSON.parse(raw));
    if (manifest.siteId !== input.siteId)
      throw new Error(
        "Recording manifest site identity does not match the binding.",
      );
    if (!/^[A-Z]{2,4}[0-9]{4}[A-Z]?$/u.test(input.code))
      throw new Error("Invalid Media Gallery course code.");
    result.status = manifest.status;
    result.issues.push(...manifest.errors);
    if (manifest.status !== "complete" && !manifest.errors.length)
      result.issues.push(
        `Gallery scan ${manifest.status}. Resume this site manually.`,
      );
    if (manifest.status === "failed" || manifest.status === "refused")
      return result;
    const statePath = join(input.stateRoot, "recordings.json");
    await ordinaryDirectory(input.stateRoot, true, input.preview);
    const rows = await readGalleryState(statePath, input.code);
    const candidates = new Map<string, Recording>();
    const duplicates = new Set<string>();
    const manifestIds = new Set<string>();
    for (const [index, value] of manifest.recordings.entries()) {
      if (value && typeof value === "object" && "id" in value) {
        const id = identity.safeParse(value.id);
        if (id.success) {
          if (manifestIds.has(id.data)) duplicates.add(id.data);
          manifestIds.add(id.data);
        }
      }
      const parsed = recording.safeParse(value);
      if (!parsed.success) {
        result.issues.push(
          `Recording ${index + 1} has invalid ${parsed.error.issues.map(({ path }) => path.join(".")).join(", ")}.`,
        );
        continue;
      }
      candidates.set(parsed.data.id, parsed.data);
    }
    for (const id of duplicates) {
      candidates.delete(id);
      result.issues.push(
        `Recording ID ${id} occurs more than once in this site.`,
      );
    }
    const planned = new Set<string>();
    for (const id of [...candidates.keys()].sort()) {
      const item = candidates.get(id);
      if (!item) continue;
      try {
        const filed = await fileRecording(
          input,
          item,
          rows,
          statePath,
          unavailableWeeks,
          planned,
        );
        if ("issue" in filed && filed.issue)
          result.issues.push(`${item.id} · ${filed.issue}`);
        if (filed.links || !lessons.has(filed.path))
          lessons.set(filed.path, filed.links ?? null);
        if (filed.changed) {
          result.changed++;
          planned.add(filed.path);
        }
      } catch (error) {
        if (
          (!item.date || !item.week || !item.purpose) &&
          manifest.errors.some(
            (message) =>
              message.startsWith(`${item.id} · `) &&
              /verify session|instructional week/iu.test(message),
          )
        )
          continue;
        result.issues.push(`${item.id} · ${reason(error)}`);
      }
    }
    if (result.issues.length) result.status = "partial";
    return result;
  } catch (error) {
    result.status = "failed";
    result.issues.push(reason(error));
    return result;
  }
}

export function galleryGaps(key: string, issues: readonly string[]) {
  const groups = new Map<string, Set<string>>();
  for (const issue of issues) {
    const position = issue.indexOf(" · ");
    const reason = position === -1 ? issue : issue.slice(position + 3);
    const ids = groups.get(reason) ?? new Set<string>();
    if (position !== -1) ids.add(issue.slice(0, position));
    groups.set(reason, ids);
  }
  return Array.from(groups, ([reason, ids]) =>
    [
      `${key} gallery`,
      ids.size === 0
        ? ""
        : ids.size === 1
          ? [...ids][0]
          : `${ids.size} recordings`,
      reason,
    ]
      .filter(Boolean)
      .join(" · "),
  );
}
