import type { Stats } from "node:fs";
import { constants } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
} from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";

import { maximumClockSlots } from "./clock-interval.js";
import type { Target } from "./request.js";

export function journalTargetKey(target: Target): string {
  return JSON.stringify(
    "module" in target
      ? { semester: target.semester, module: target.module }
      : { researchProject: target.researchProject },
  );
}

const filename = "ledger.sqlite";
const rollbackJournal = `${filename}-journal`;
const applicationId = 0x414f5346;
const schemaVersion = 3;
const schema = [
  `CREATE TABLE revisions (
    target TEXT NOT NULL,
    session TEXT NOT NULL,
    activity TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision > 0),
    current INTEGER NOT NULL CHECK(current IN (0, 1)),
    digest TEXT NOT NULL,
    evidence_ref TEXT NOT NULL,
    intent TEXT NOT NULL,
    plan TEXT NOT NULL,
    plan_origin INTEGER NOT NULL CHECK(plan_origin > 0),
    previous_record TEXT,
    phase TEXT NOT NULL CHECK(phase IN ('prepared', 'recorded', 'planned', 'done')),
    record TEXT,
    task_plan TEXT,
    task_result TEXT,
    task_list TEXT,
    task_id TEXT,
    PRIMARY KEY (target, session, activity, revision),
    CHECK ((task_list IS NULL) = (task_id IS NULL))
  ) STRICT`,
  "CREATE UNIQUE INDEX current_activity ON revisions(target, session, activity) WHERE current = 1",
  "CREATE INDEX settled_activity ON revisions(target, session, activity, revision DESC) WHERE phase = 'done'",
  "CREATE INDEX evidence_reference ON revisions(evidence_ref)",
  "CREATE INDEX linked_task ON revisions(task_list, task_id) WHERE phase = 'done'",
  "CREATE INDEX task_operation ON revisions(json_extract(task_plan, '$.operationId'))",
  `CREATE TABLE native_clock (
    digest TEXT NOT NULL,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND ${maximumClockSlots - 1}),
    required INTEGER NOT NULL CHECK(required BETWEEN 1 AND ${maximumClockSlots} AND slot < required),
    task_list TEXT NOT NULL,
    task_id TEXT NOT NULL,
    binding TEXT NOT NULL,
    witness TEXT,
    PRIMARY KEY (digest, slot),
    UNIQUE (digest, task_id)
  ) STRICT`,
  "CREATE INDEX native_clock_task ON native_clock(task_list, task_id)",
  `CREATE TABLE task_timing_handoffs (
    target TEXT NOT NULL,
    session TEXT NOT NULL,
    operation_id TEXT NOT NULL,
    plan_digest TEXT NOT NULL,
    evidence_ref TEXT NOT NULL,
    definition_digest TEXT NOT NULL,
    fallback_date TEXT NOT NULL,
    timing TEXT,
    PRIMARY KEY (target, session)
  ) STRICT`,
];

const missing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

async function stat(path: string): Promise<Stats | undefined> {
  return lstat(path).catch((error: unknown) => {
    if (!missing(error)) throw error;
    return undefined;
  });
}

async function canonicalRoot(root: string): Promise<Stats> {
  if (
    !isAbsolute(root) ||
    resolve(root) !== root ||
    (await realpath(root)) !== root
  )
    throw new Error("Finish state root must be absolute and canonical.");
  const metadata = await lstat(root);
  if (
    !metadata.isDirectory() ||
    metadata.uid !== process.getuid?.() ||
    (metadata.mode & 0o022) !== 0
  )
    throw new Error(
      "Finish state root must be an owned directory protected from other writers.",
    );
  return metadata;
}

async function requireDirectory(path: string, create: boolean) {
  if (create) {
    let created = true;
    await mkdir(path, { mode: 0o700 }).catch((error: unknown) => {
      if (
        !(error instanceof Error && "code" in error && error.code === "EEXIST")
      )
        throw error;
      created = false;
    });
    if (created) {
      // Grant the owner access even when they disabled owner bits in their umask.
      await chmod(path, 0o700);
    }
  }
  const metadata = await stat(path);
  if (!metadata) return undefined;
  if (
    !metadata.isDirectory() ||
    metadata.uid !== process.getuid?.() ||
    (metadata.mode & 0o7777) !== 0o700 ||
    (await realpath(path)) !== path
  )
    throw new Error("Finish journal directory must be canonical and private.");
  return metadata;
}

async function requirePrivateFile(path: string) {
  const metadata = await lstat(path);
  if (
    !metadata.isFile() ||
    metadata.uid !== process.getuid?.() ||
    metadata.nlink !== 1 ||
    (metadata.mode & 0o7777) !== 0o600 ||
    (await realpath(path)) !== path
  )
    throw new Error("Finish journal files must be ordinary private files.");
}

async function hasLedger(directory: string): Promise<boolean> {
  const files = await readdir(directory);
  for (const file of files) {
    if (file !== filename && file !== rollbackJournal)
      throw new Error(
        "Unexpected file in the private Finish journal directory.",
      );
    await requirePrivateFile(join(directory, file));
  }
  if (files.includes(filename)) return true;
  if (files.includes(rollbackJournal))
    throw new Error(
      "Unexpected Finish journal recovery file without its ledger.",
    );
  return false;
}

function openLedger(path: string) {
  return new DatabaseSync(`${pathToFileURL(path).href}?mode=rw`, {
    timeout: 0,
  });
}

function configure(database: DatabaseSync): void {
  // EXTRA includes FULL and synchronizes rollback-journal deletion on commit.
  database.exec(
    "PRAGMA trusted_schema=OFF; PRAGMA synchronous=EXTRA; PRAGMA fullfsync=ON;",
  );
  if (
    database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete" ||
    database.prepare("PRAGMA synchronous").get()?.synchronous !== 3
  )
    throw new Error(
      "Finish journal requires durable SQLite rollback journaling.",
    );
}

function verifySchema(database: DatabaseSync): void {
  const version = database.prepare("PRAGMA user_version").get()?.user_version;
  if (
    database.prepare("PRAGMA application_id").get()?.application_id !==
      applicationId ||
    version !== schemaVersion
  )
    throw new Error("Unsupported or corrupt Finish journal.");
  const definitions = database
    .prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL")
    .all();
  if (
    definitions.length !== schema.length ||
    !schema.every((sql) =>
      definitions.some((definition) => definition.sql === sql),
    ) ||
    database.prepare("PRAGMA quick_check(1)").get()?.quick_check !== "ok"
  )
    throw new Error("Finish journal integrity check failed.");
}

async function syncDirectory(path: string) {
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function initialize(stateRoot: string, directory: string) {
  const staging = join(stateRoot, "finish-journal.initializing");
  await requireDirectory(staging, true);
  const path = join(staging, filename);
  if (!(await hasLedger(staging))) {
    const file = await open(path, "wx", 0o600);
    try {
      await file.chmod(0o600);
    } finally {
      await file.close();
    }
  }
  const database = openLedger(path);
  try {
    configure(database);
    if (
      database.prepare("PRAGMA application_id").get()?.application_id === 0 &&
      database.prepare("PRAGMA user_version").get()?.user_version === 0 &&
      database.prepare("SELECT count(*) AS count FROM sqlite_schema").get()
        ?.count === 0
    ) {
      database.exec("BEGIN IMMEDIATE");
      for (const definition of schema) database.exec(definition);
      database.exec(
        `PRAGMA application_id=${applicationId}; PRAGMA user_version=${schemaVersion}; COMMIT;`,
      );
    }
    verifySchema(database);
    if (
      database.prepare("SELECT 1 FROM revisions LIMIT 1").get() ||
      database.prepare("SELECT 1 FROM native_clock LIMIT 1").get() ||
      database.prepare("SELECT 1 FROM task_timing_handoffs LIMIT 1").get()
    )
      throw new Error(
        "Unpublished Finish journal unexpectedly contains history.",
      );
  } finally {
    database.close();
  }
  await syncDirectory(staging);
  await rename(staging, directory);
  await syncDirectory(stateRoot);
}

const sameNode = (left: Stats, right: Stats) =>
  left.dev === right.dev && left.ino === right.ino;

export async function withFinishDatabase<T>(
  stateRoot: string,
  create: boolean,
  run: (database: DatabaseSync | undefined) => Promise<T>,
): Promise<T> {
  const root = await canonicalRoot(stateRoot);
  const directory = join(stateRoot, "finish-journal");
  const initial = await requireDirectory(directory, false);
  if (!create && !initial) return run(undefined);
  const path = join(directory, filename);
  const result = await withJournalMutationOwner(
    { stateRoot, journalPath: path, existingOnly: !create },
    async (ownedPath) => {
      const current = await requireDirectory(directory, false);
      if (
        ownedPath !== path ||
        (initial && (!current || !sameNode(initial, current))) ||
        !sameNode(root, await canonicalRoot(stateRoot))
      )
        throw new Error(
          "Finish journal identity changed while acquiring ownership.",
        );
      if (!current) {
        if (!create)
          throw new Error(
            "Finish journal disappeared while acquiring ownership.",
          );
        await initialize(stateRoot, directory);
      }
      if (!(await hasLedger(directory)))
        throw new Error("Published Finish journal is missing its ledger.");
      const database = openLedger(path);
      try {
        configure(database);
        verifySchema(database);
        return await run(database);
      } finally {
        database.close();
      }
    },
  );
  if (result.kind === "refused") throw new Error(result.evidence);
  return result.value;
}
