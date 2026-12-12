import { createHash, randomUUID } from "node:crypto";
import { type BigIntStats, constants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import {
  galleryRoot,
  galleryStructure,
  galleryWeekPaths,
} from "../contract/media-gallery.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { readNoFollow, independentFile } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { replaceText, stageExclusive } from "./publication.js";

const textLimit = 16 * 1024 * 1024;
const sha = z.string().regex(/^[a-f0-9]{64}$/u);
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
const recording = z.object({
  id: identity,
  title: z.string(),
  date: date.nullable(),
  week: week.nullable(),
  purpose: purpose.nullable(),
  videoPath: z.string(),
  videoSha256: sha,
  textPath: z.string(),
  textSha256: sha,
  notes: z.string(),
});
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
});
const stateSchema = z.object({
  version: z.literal(1),
  reservations: z.array(reservation),
});
type Reservation = z.infer<typeof reservation>;
type Recording = z.infer<typeof recording>;
type GalleryInput = {
  binary: string;
  moduleRoot: string;
  code: string;
  siteRoot: string;
  siteId: string;
  stateRoot: string;
  preview: boolean;
};
type GalleryResult = {
  status: string;
  files: string[];
  changed: number;
  issues: string[];
};

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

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

export async function ensureGallery(moduleRoot: string, preview = false) {
  await ordinaryDirectory(moduleRoot, false, preview);
  for (const [path] of galleryStructure)
    await ordinaryDirectory(join(moduleRoot, path), true, preview);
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

async function sourcePath(root: string, path: string) {
  if (
    !isAbsolute(path) ||
    /[\r\n\0]/u.test(path) ||
    path === root ||
    !isContainedBy(root, path) ||
    (await realpath(path)) !== path
  )
    throw new Error(
      "Recording paths must identify ordinary files inside this site.",
    );
  return path;
}

async function transcript(root: string, item: Recording) {
  const path = await sourcePath(root, item.textPath);
  const info = await lstat(path);
  if (!info.isFile() || info.nlink !== 1)
    throw new Error("Transcript source must be an independent file.");
  const raw = await readNoFollow(path, textLimit);
  if (sha256(raw) !== item.textSha256 || (await realpath(path)) !== path)
    throw new Error("Transcript digest mismatch.");
  const body = raw.replace(/^\uFEFF/u, "").trim();
  if (!body || /\p{Cc}/u.test(body.replace(/[\t\r\n]/gu, "")))
    throw new Error("Transcript must contain readable text.");
  if (
    /^WEBVTT\b|^\d\d:\d\d:\d\d[.,]\d+\s+-->/mu.test(body) ||
    /(.{20,120}?)(?:\s*\1){5}/iu.test(body.slice(0, 64000))
  )
    throw new Error(
      "Unprocessed cues or repeated speech. Check the local transcript.",
    );
  return body;
}

function location(code: string, row: Reservation) {
  const name = row.part === 1 ? row.purpose : `${row.purpose} Part ${row.part}`;
  return `${galleryWeekPaths[row.week - 1]}/${code}-${row.date}-${name}.txt`;
}

function filenameKey(path: string) {
  return path.normalize("NFD").toLowerCase();
}

async function readState(path: string, code: string) {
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
    const key = filenameKey(location(code, row));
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
    [...rows.values()].map((entry) => filenameKey(location(input.code, entry))),
  );
  for (let part = 1; part <= 9999; part++) {
    const candidate = { ...row, part };
    const path = location(input.code, candidate);
    if (
      !paths.has(filenameKey(path)) &&
      !(await optionalLstat(join(input.moduleRoot, path)))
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
  const key = sha256(JSON.stringify([input.siteId, item.id]));
  const prior = rows.get(key);
  const weekPath = galleryWeekPaths[(prior?.week ?? item.week) - 1];
  if (!weekPath || unavailableWeeks.has(weekPath))
    throw new Error("The recording’s week folder is unavailable.");
  if (prior && (prior.date !== item.date || prior.week !== item.week))
    throw new Error(
      "Session date or week changed. Verify placement before moving the existing transcript.",
    );

  const body = await transcript(input.siteRoot, item);
  const videoIdentity = await verifyVideo(input.siteRoot, item, prior);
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
    const path = location(input.code, duplicate);
    if (input.preview && planned.has(path)) return { path, changed: false };
    const target = join(input.moduleRoot, path);
    await ordinaryDirectory(dirname(target), false, input.preview);
    const published = await currentText(target);
    if (
      published === null ||
      sha256(published) !== duplicate.digest ||
      (await realpath(duplicate.videoPath)) !== duplicate.videoPath ||
      fingerprint(await lstat(duplicate.videoPath, { bigint: true })) !==
        duplicate.videoIdentity
    )
      throw new Error(
        "Duplicate recording’s existing transcript or video needs reconciliation.",
      );
    return { path, changed: false };
  }

  const row =
    prior ??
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
  const path = location(input.code, row);
  const target = join(input.moduleRoot, path);
  const before = await currentText(target);
  const current = before === null ? null : sha256(before);
  const updated = [
    `${input.code} | ${row.date} (Singapore) | ${row.purpose}${row.part > 1 ? ` Part ${row.part}` : ""}`,
    `Recording: ${row.title} [${key.slice(0, 16)}]`,
    `Video: ${pathToFileURL(item.videoPath).href}`,
    `Mac video path: ${item.videoPath}`,
    "",
    body,
    "",
  ].join("\n");
  const digest = sha256(updated);
  if (current !== null && current !== row.digest && current !== row.pending)
    throw new Error(
      "Preserved the edited transcript. Compare local edits with the producer text.",
    );

  const write = current !== digest;
  const media = {
    video: item.videoSha256,
    videoPath: item.videoPath,
    videoIdentity,
  };
  const next = { ...row, ...media, digest, pending: null };
  if (write && !input.preview) {
    rows.set(key, { ...row, ...media, digest: current, pending: digest });
    await writeState(statePath, rows);
    if (before === null) {
      await stageExclusive(
        input.binary,
        target,
        (file) => file.writeFile(updated),
        async (temp) => {
          if ((await readNoFollow(temp, textLimit + 16384)) !== updated)
            throw new Error("Incomplete transcript publication.");
        },
      );
    } else {
      await replaceText(input.binary, target, before, updated);
    }
    if ((await currentText(target)) !== updated)
      throw new Error("Gallery transcript changed during publication.");
  }
  rows.set(key, next);
  if (!input.preview && JSON.stringify(prior) !== JSON.stringify(next))
    await writeState(statePath, rows);
  return { path, changed: write };
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function fileGallery(input: GalleryInput): Promise<GalleryResult> {
  const result: GalleryResult = {
    status: "absent",
    files: [],
    changed: 0,
    issues: [],
  };
  try {
    await ordinaryDirectory(input.siteRoot, false, input.preview);
    const path = join(input.siteRoot, "recordings.json");
    const info = await optionalLstat(path);
    if (!info) return result;
    if (!info.isFile() || info.nlink !== 1 || (await realpath(path)) !== path)
      throw new Error("Expected an ordinary recordings.json inside this site.");
    const manifest = manifestSchema.parse(
      JSON.parse(await readNoFollow(path, textLimit)),
    );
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

    const statePath = join(input.stateRoot, "recordings.json");
    await ordinaryDirectory(input.stateRoot, true, input.preview);
    const rows = await readState(statePath, input.code);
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
        if (!result.files.includes(filed.path)) result.files.push(filed.path);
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
