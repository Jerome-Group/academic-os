import { lstat, readdir, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { PapersConfig } from "../config/generated/configuration-1.js";
import { isAcademicYear } from "../contract/academic-name.js";
import { decode, digest, pathKey } from "../imports/records.js";
import { systemPlistReader } from "../launchd/external-storage-policy.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { independentFile, readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { type SourceRow, sourceRow } from "./source.js";

function classify(path: string) {
  const match =
    /^((\d{4}-\d{4}) (?:Semester ([12])|Special Term))\/((?:[A-Z]{2,4}\d{4}[A-Z]? )+)\1(.*?)\.pdf$/u.exec(
      path,
    );
  const year = match?.[2];
  const valid = year && isAcademicYear(year);
  const label = match?.[5]?.trim() ?? "";
  const type = !valid
    ? "unknown"
    : !label
      ? "exam"
      : /^appendix\b/iu.test(label)
        ? "appendix"
        : /^answer sheet\b/iu.test(label)
          ? "answer-sheet"
          : /^(?:answers?|solutions?)\b/iu.test(label)
            ? "answers"
            : /^(?:practice|mock|sample)\b/iu.test(label)
              ? "practice"
              : "other";
  return {
    courses:
      match?.[4]?.trim().split(" ") ??
      path.toUpperCase().match(/[A-Z]{2,4}\d{4}[A-Z]?/gu) ??
      [],
    academicYear: valid ? year : null,
    semester: match?.[3] === "1" ? 1 : match?.[3] === "2" ? 2 : null,
    type,
  } as const;
}

export function catalog(
  config: PapersConfig,
  files: SourceRow[],
  previous: string | null,
) {
  const host = config.ssh;
  return {
    schemaVersion: 1,
    source: sha256(
      JSON.stringify([config.sourceRoot, host?.hostUUID, host?.volumeUUID]),
    ),
    previous,
    papers: files.map((row) => ({ ...row, ...classify(row.path) })),
  };
}
export type Catalog = ReturnType<typeof catalog>;
export type Paper = Catalog["papers"][number];
export type Edition = { digest: string; index: Catalog; number: number };
export const objectPath = (root: string, id: string) =>
  join(root, "objects", `${digest.parse(id)}.pdf`);
const indexed = z.strictObject({
  schemaVersion: z.literal(1),
  source: digest,
  previous: digest.nullable(),
  papers: z.array(sourceRow.strip()).min(1).max(20000),
});

export async function privateFolder(path: string, device?: number) {
  const info = await lstat(path);
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    info.mode & 0o077 ||
    (await realpath(path)) !== path ||
    (device !== undefined && info.dev !== device)
  )
    throw new Error(
      "Use an ordinary private papers directory on the configured volume, mode 0700.",
    );
  return info.dev;
}

export async function checkShelf(
  config: PapersConfig,
  drive: string,
  state: string,
) {
  const { root, ssh, sourceRoot } = config;
  const device = await privateFolder(root);
  if (
    (await readdir(root)).some(
      (name) => !["objects", "indexes", ".DS_Store"].includes(name),
    )
  ) {
    throw new Error("Use a dedicated directory for the paper mirror.");
  }
  for (const other of [drive, state, ...(ssh ? [] : [sourceRoot])])
    if (isContainedBy(other, root) || isContainedBy(root, other))
      throw new Error(
        "Separate the paper mirror from Drive, private state and the source.",
      );
  for (let p = root; p !== dirname(p); p = dirname(p))
    if (await optionalLstat(join(p, ".git")))
      throw new Error("Keep the mirror outside source control.");
  if (ssh) {
    const volume = ssh.mirrorVolume;
    const info = systemPlistReader("diskutil", ["info", "-plist", volume]);
    if (
      info.MountPoint !== volume ||
      info.VolumeUUID !== ssh.mirrorUUID ||
      info.Internal !== false ||
      !isContainedBy(volume, root) ||
      (await lstat(volume)).dev !== device
    )
      throw new Error("Check the external mirror volume.");
  }
  for (const folder of ["objects", "indexes"]) {
    const sub = join(root, folder);
    if (await optionalLstat(sub)) await privateFolder(sub, device);
  }
  return device;
}
export function indexPath(root: string, n: number, hash: string) {
  return join(root, "indexes", `${String(n).padStart(6, "0")}-${hash}.json`);
}
export async function latest(
  config: PapersConfig,
  requested?: string,
): Promise<Edition | undefined> {
  const folder = join(config.root, "indexes");
  if (!(await optionalLstat(folder))) return;
  const names = (await readdir(folder))
    .filter((n) => !n.startsWith("."))
    .sort();
  let previous: string | null = null;
  let last: Edition | undefined;
  for (const [i, name] of names.entries()) {
    const id = /^\d{6}-([a-f0-9]{64})\.json$/u.exec(name)?.[1];
    const path = join(folder, name);
    if (!id || indexPath(config.root, i + 1, id) !== path)
      throw new Error("Check the sequence of paper indexes.");
    await independentFile(path);
    const text = await readNoFollow(path, 32 * 1024 * 1024);
    const data = decode(text, indexed, "paper index");
    const index = catalog(config, data.papers, previous);
    if (
      sha256(text) !== id ||
      JSON.stringify(index) !== text ||
      new Set(index.papers.map((row) => pathKey(row.path))).size !==
        index.papers.length
    )
      throw new Error("Paper index, source or history differs.");
    last = { digest: id, index, number: i + 1 };
    if (requested === id) return last;
    previous = id;
  }
  return last;
}
