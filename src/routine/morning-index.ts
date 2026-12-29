import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sha256 } from "../checksum.js";
import { independentFile, resolveSafeFile } from "../mounted/read-safe-file.js";
import { OperationalError } from "../operational-error.js";

export async function fileStamp(
  root: string,
  relative: string,
  independent = false,
): Promise<string> {
  const path = await resolveSafeFile(root, relative.split("/"), relative);
  const s = independent
    ? await independentFile(path)
    : await lstat(path, { bigint: true });
  if (!s.isFile()) throw new Error(`${relative} is no longer a file.`);
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
}

export class MorningIndex {
  readonly work = { checked: 0, reused: 0 };
  constructor(
    private db: DatabaseSync,
    private now: Date,
  ) {}

  // Advance the site baseline only after the entire schedule has been read back.
  // Byte observations may be reused even when an attempt never reaches this point.
  acceptEditions(site: string, keys: string[]) {
    const row = this.db
      .prepare("SELECT editions,checksum FROM accepted WHERE site=?")
      .get(site);
    const editions = JSON.stringify(keys.toSorted());
    const checksum = sha256(site + editions);
    if (row?.editions === editions && row.checksum === checksum) return 0;
    const previous =
      typeof row?.editions === "string" &&
      row.checksum === sha256(site + row.editions)
        ? new Set<string>(JSON.parse(row.editions))
        : null;
    this.db
      .prepare(
        "INSERT OR REPLACE INTO accepted(site,editions,checksum) VALUES (?,?,?)",
      )
      .run(site, editions, checksum);
    return previous ? keys.filter((key) => !previous.has(key)).length : 0;
  }

  async observe<T>(
    key: string,
    stamp: () => Promise<string>,
    read: () => Promise<{ digest: string; value: T }>,
  ) {
    const before = await stamp();
    const row = this.db
      .prepare(
        "SELECT stamp, checked, digest, value, checksum FROM observations WHERE key=?",
      )
      .get(key);
    const elapsed = this.now.getTime() - Number(row?.checked);
    if (
      row &&
      row.stamp === before &&
      elapsed >= 0 &&
      elapsed < 7 * 86_400_000 &&
      typeof row.value === "string" &&
      typeof row.digest === "string" &&
      row.checksum === sha256(key + before + row.digest + row.value)
    ) {
      this.work.reused++;
      return {
        value: JSON.parse(row.value) as T,
        digest: row.digest,
        changed: false,
      };
    }
    const { digest, value } = await read();
    this.work.checked++;
    if ((await stamp()) !== before)
      throw new Error(
        "Source changed during observation. Retry on the next run.",
      );
    const json = JSON.stringify(value);
    this.db
      .prepare(
        "INSERT OR REPLACE INTO observations(key,stamp,checked,digest,value,checksum) VALUES (?,?,?,?,?,?)",
      )
      .run(
        key,
        before,
        this.now.getTime(),
        digest,
        json,
        sha256(key + before + digest + json),
      );
    return {
      value,
      digest,
      changed: row !== undefined && row.digest !== digest,
    };
  }
}

async function privateDirectory(
  stateRoot: string,
  scope: "morning" | "filing" | "papers",
) {
  for (
    let parent = stateRoot;
    parent !== dirname(parent);
    parent = dirname(parent)
  ) {
    if (await metadata(join(parent, ".git")))
      throw new OperationalError(
        "unsafe-state-root",
        "Morning state cannot be inside a checkout.",
      );
  }
  const directory = join(stateRoot, scope);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o077) !== 0 ||
    (await realpath(directory)) !== directory
  )
    throw new OperationalError(
      "unsafe-state-root",
      "Use an ordinary private morning directory with mode 0700.",
    );
  return directory;
}

async function metadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

export async function withMorningIndex<T>(
  stateRoot: string,
  now: Date,
  rebuild: boolean,
  work: (index: MorningIndex, directory: string) => Promise<T>,
  scope: "morning" | "filing" | "papers" = "morning",
) {
  const directory = await privateDirectory(stateRoot, scope);
  const path = join(directory, "index.sqlite");
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const info = await metadata(path + suffix);
    if (
      info &&
      (!info.isFile() ||
        info.uid !== process.getuid?.() ||
        info.nlink !== 1 ||
        (info.mode & 0o077) !== 0)
    )
      throw new OperationalError(
        "unsafe-state-root",
        "Unsafe morning index or journal.",
      );
    if (!suffix && !info) await (await open(path, "wx", 0o600)).close();
  }
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-2048; BEGIN IMMEDIATE;",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS observations(key TEXT PRIMARY KEY, stamp TEXT NOT NULL, checked INTEGER NOT NULL, digest TEXT NOT NULL, value TEXT NOT NULL, checksum TEXT NOT NULL) STRICT",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS accepted(site TEXT PRIMARY KEY, editions TEXT NOT NULL, checksum TEXT NOT NULL) STRICT",
    );
    if (rebuild) db.exec("DELETE FROM observations; DELETE FROM accepted");
    const result = await work(new MorningIndex(db, now), directory);
    db.exec("COMMIT");
    return result;
  } finally {
    // Closing rolls an unfinished transaction back and releases the writer on process exit.
    db.close();
  }
}
