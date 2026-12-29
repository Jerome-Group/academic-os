import { mkdir, statfs } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import { checksumFile } from "../checksum-file.js";
import type { PapersConfig } from "../config/generated/configuration-1.js";
import { type Publisher, stageExclusive } from "../curation/publication.js";
import { independentFile, readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import {
  catalog,
  type Edition,
  indexPath,
  latest,
  objectPath,
  privateFolder,
} from "./catalog.js";
import { inventory, receive, type SourceRow } from "./source.js";

export async function verifyPaper(path: string, row: SourceRow) {
  const stamp = await independentFile(path);
  const actual = await checksumFile(path, stamp);
  if (actual.sha256 !== row.sha256 || actual.size !== BigInt(row.bytes))
    throw new Error("Paper bytes differ from the verified archive.");
}
export async function refresh(
  config: PapersConfig,
  current: Edition | undefined,
  device: number,
  publish: Publisher,
  apply: boolean,
  progress = { transferred: 0, bytesTransferred: 0 },
) {
  const { root } = config;
  const files = await inventory(config);
  const incoming = new Map(files.map((row) => [row.path, row.sha256]));
  const prior = current?.index.papers ?? [];
  const missing = prior.filter((p) => !incoming.has(p.path));
  if (missing.length)
    throw new Error(
      `Missing ${missing.length} previous source files. Check the archive before refreshing.`,
    );
  const index = catalog(config, files, current?.digest ?? null);
  const text = JSON.stringify(index);
  if (Buffer.byteLength(text) > 32 * 1024 * 1024)
    throw new Error("Paper index exceeds its bound.");
  const changed = !isDeepStrictEqual(prior, index.papers);
  const unique = new Map(files.map((r) => [r.sha256, r]));
  const wanted: SourceRow[] = [];
  for (const row of unique.values()) {
    const path = objectPath(root, row.sha256);
    const info = await optionalLstat(path);
    if (info) {
      if (info.nlink !== 1) throw new Error("Check the linked mirror object.");
      await verifyPaper(path, row);
    } else wanted.push(row);
  }
  const needed = wanted.reduce((n, r) => n + r.bytes, 0);
  const disk = await statfs(root);
  if (disk.bavail * disk.bsize < needed + 64 * 1024 * 1024)
    throw new Error("Insufficient space for a verified paper refresh.");
  const stats = {
    added: files.length - prior.length,
    revisions: prior.filter((p) => incoming.get(p.path) !== p.sha256).length,
    duplicates: files.length - unique.size,
    required: needed,
    wanted: wanted.length,
    ...progress,
    changed,
  };
  if (!apply) return { current, stats };
  for (const name of ["objects", "indexes"]) {
    const path = join(root, name);
    if (!(await optionalLstat(path))) await mkdir(path, { mode: 0o700 });
    await privateFolder(path, device);
  }
  await receive(config, wanted, async (row, chunks) => {
    const path = objectPath(root, row.sha256);
    await stageExclusive(
      publish,
      path,
      (file) => file.writeFile(chunks),
      (temp) => verifyPaper(temp, row),
    );
    stats.transferred++;
    stats.bytesTransferred += row.bytes;
    progress.transferred = stats.transferred;
    progress.bytesTransferred = stats.bytesTransferred;
  });
  if (!changed && !wanted.length) return { current, stats };
  if (!isDeepStrictEqual(await inventory(config), files))
    throw new Error(
      "Source changed during transfer. Retry to reuse the verified copies.",
    );
  for (const row of unique.values())
    await verifyPaper(objectPath(root, row.sha256), row);
  if (!changed) return { current, stats };
  const digest = sha256(text);
  const path = indexPath(root, (current?.number ?? 0) + 1, digest);
  if ((await latest(config))?.digest !== current?.digest)
    throw new Error("Mirror advanced during refresh.");
  await stageExclusive(
    publish,
    path,
    (file) => file.writeFile(text),
    async (temp) => {
      if ((await readNoFollow(temp)) !== text)
        throw new Error("Incomplete paper index.");
    },
  );
  const next = await latest(config);
  if (next?.digest !== digest)
    throw new Error("Confirm the published paper index before filing.");
  return { current: next, stats };
}
