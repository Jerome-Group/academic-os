import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, lstatSync, readdirSync, realpathSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const maxBytes = 64 * 1024 * 1024;
const maxTurns = 64;
export const readFlags =
  constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function requireLocal(condition) {
  if (!condition) throw new Error("LOCAL_EVIDENCE_UNAVAILABLE");
}

function requireOwnedDirectory(path) {
  const info = lstatSync(path);
  requireLocal(
    info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o022),
  );
}

export function ownedFile(path) {
  const file = lstatSync(path, { bigint: true });
  requireLocal(
    file.isFile() &&
      file.uid === BigInt(process.getuid()) &&
      file.nlink === 1n &&
      (file.mode & 0o022n) === 0n &&
      realpathSync(path) === path,
  );
  return file;
}

export function codexHome() {
  const home = process.env.CODEX_HOME ?? join(homedir(), ".codex");
  requireLocal(realpathSync(home) === home);
  requireOwnedDirectory(home);
  return home;
}

export async function withRolloutIndex(home, inspect) {
  const names = readdirSync(home);
  const databases = names.filter((name) => /^state_\d+\.sqlite$/u.test(name));
  requireLocal(databases.length === 1);
  const name = databases[0];
  const path = join(home, name);
  ownedFile(path);
  const wal = names.includes(`${name}-wal`);
  const shm = names.includes(`${name}-shm`);
  requireLocal(wal === shm && !names.includes(`${name}-journal`));
  const header = Buffer.alloc(20);
  const probe = await open(path, readFlags);
  try {
    const { bytesRead } = await probe.read(header, 0, header.length, 0);
    requireLocal(
      bytesRead === header.length &&
        header.subarray(0, 16).equals(Buffer.from("SQLite format 3\0")) &&
        header[18] === (wal ? 2 : 1) &&
        header[19] === header[18],
    );
  } finally {
    await probe.close();
  }
  if (wal) {
    ownedFile(`${path}-wal`);
    ownedFile(`${path}-shm`);
  }
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(`${pathToFileURL(path).href}?mode=ro`, {
    readOnly: true,
  });
  try {
    return inspect(db);
  } finally {
    db.close();
  }
}

function indexedRollout(home, threadId) {
  return withRolloutIndex(home, (db) => {
    const rows = db
      .prepare("SELECT rollout_path FROM threads WHERE id = ? LIMIT 2")
      .all(threadId);
    requireLocal(rows.length === 1 && typeof rows[0].rollout_path === "string");
    return rows[0].rollout_path;
  });
}

export function sameFile(a, b) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  );
}

function seconds(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 253_402_300_799;
}

function preview(value, limit) {
  const head = value
    .slice(0, limit)
    .replace(/[\p{C}\s]+/gu, " ")
    .trim();
  return value.length > limit ? `${head}…` : head;
}

export function resolveRollout(home, indexed, threadId) {
  const name = relative(home, indexed);
  const stem =
    /^(?:sessions\/\d{4}\/\d{2}\/\d{2}|archived_sessions)\/rollout-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/u.exec(
      name,
    )?.[0];
  const plain = name.replace(/\.zst$/u, "");
  const prefix = `${stem}-${threadId}`;
  const suffix = plain.slice(prefix.length, -".jsonl".length);
  requireLocal(
    stem &&
      plain.startsWith(prefix) &&
      plain.endsWith(".jsonl") &&
      (suffix === "" ||
        (suffix.startsWith("_") && uuid.test(suffix.slice(1)))) &&
      indexed === join(home, name),
  );
  let directory = home;
  for (const folder of name.split("/").slice(0, -1)) {
    directory = join(directory, folder);
    requireOwnedDirectory(directory);
  }
  if (name !== plain) {
    requireLocal(!lstatSync(join(home, plain), { throwIfNoEntry: false }));
  }
  try {
    return { path: indexed, file: ownedFile(indexed) };
  } catch (error) {
    if (name !== plain || error.code !== "ENOENT") throw error;
    const path = `${indexed}.zst`;
    return { path, file: ownedFile(path) };
  }
}

function trustedZstd() {
  const mac = process.platform === "darwin";
  const path = realpathSync(mac ? "/opt/homebrew/bin/zstd" : "/usr/bin/zstd");
  const file = lstatSync(path);
  requireLocal(
    file.isFile() &&
      !(file.mode & 0o022) &&
      (mac
        ? /^\/opt\/homebrew\/Cellar\/zstd\/[^/]+\/bin\/zstd$/u.test(path) &&
          (file.uid === process.getuid() || file.uid === 0)
        : path === "/usr/bin/zstd" && file.uid === 0),
  );
  return path;
}

async function rolloutInput(file, path, size) {
  if (path.endsWith(".zst")) {
    const result = spawnSync(trustedZstd(), ["-dqc", "-M64MB"], {
      env: {},
      stdio: [file.fd, "pipe", "ignore"],
      timeout: 2_000,
      killSignal: "SIGKILL",
      maxBuffer: maxBytes,
    });
    requireLocal(
      !result.error && result.status === 0 && result.stdout.at(-1) === 10,
    );
    return [result.stdout];
  }
  const lastByte = Buffer.alloc(1);
  await file.read(lastByte, 0, 1, size - 1);
  requireLocal(lastByte[0] === 10);
  return file.createReadStream({ autoClose: false, end: size - 1 });
}

async function* decodeUtf8(input) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  for await (const bytes of input) {
    yield decoder.decode(bytes, { stream: true });
  }
  yield decoder.decode();
}

async function localTurns({ path, file: expected }, threadId) {
  requireLocal(expected.size > 0n && expected.size <= BigInt(maxBytes));
  const file = await open(path, readFlags);
  try {
    requireLocal(sameFile(expected, await file.stat({ bigint: true })));
    const source = await rolloutInput(file, path, Number(expected.size));
    const input = Readable.from(decodeUtf8(source));
    const turns = [];
    const ids = new Set();
    const digest = createHash("sha256").update(
      JSON.stringify([threadId, path]),
    );
    let turn;
    let first = true;
    let previousMessage;
    function message(text) {
      requireLocal(turn && typeof text === "string");
      if (!text.trim()) return;
      const hash = createHash("sha256").update(text).digest("hex");
      digest.update(hash);
      // Codex may mirror one message into adjacent response and event rows.
      if (hash === previousMessage) return;
      previousMessage = hash;
      requireLocal(turn.messages.length < 4);
      turn.messages.push(preview(text, 96));
    }
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      requireLocal(line.length > 0);
      const row = JSON.parse(line);
      const event = row.payload;
      requireLocal(
        typeof event === "object" && event !== null && !Array.isArray(event),
      );
      if (first) {
        requireLocal(
          row.type === "session_meta" &&
            event.id === threadId &&
            event.history_base == null &&
            !event.forked_from_id &&
            !event.parent_thread_id,
        );
        first = false;
        continue;
      }
      requireLocal(row.type !== "session_meta" && row.type !== "compacted");
      if (row.type === "response_item") {
        requireLocal(
          !["compaction", "context_compaction"].includes(event.type),
        );
        if (turn && event.type === "message" && event.role === "user") {
          requireLocal(Array.isArray(event.content));
          const parts = [];
          for (const block of event.content) {
            if (block?.type === "input_image") {
              parts.push("[image]");
              digest.update(JSON.stringify(block));
            } else {
              requireLocal(
                block?.type === "input_text" && typeof block.text === "string",
              );
              if (block.text.trim()) parts.push(block.text);
            }
          }
          message(parts.join("\n"));
        }
        continue;
      }
      if (row.type !== "event_msg") continue;
      switch (event.type) {
        case "thread_rolled_back":
        case "context_compacted":
        case "turn_aborted":
        case "turn_started":
        case "turn_complete":
          requireLocal(false);
          break;
        case "task_started": {
          const attribution = event.turn_attribution;
          requireLocal(
            !turn &&
              typeof event.turn_id === "string" &&
              uuid.test(event.turn_id) &&
              attribution?.turn_trigger === "composer" &&
              attribution.turn_id === event.turn_id &&
              attribution.parent_turn_id == null &&
              (attribution.root_turn_id == null ||
                attribution.root_turn_id === event.turn_id) &&
              (event.root_turn_id == null ||
                event.root_turn_id === event.turn_id) &&
              !ids.has(event.turn_id) &&
              seconds(event.started_at) &&
              (turns.length === 0 ||
                turns.at(-1).completedAt <= event.started_at) &&
              turns.length < maxTurns,
          );
          turn = {
            id: event.turn_id,
            startedAt: event.started_at,
            completedAt: null,
            status: "inProgress",
            messages: [],
            handoff: "",
          };
          ids.add(turn.id);
          turns.push(turn);
          previousMessage = undefined;
          digest.update(
            JSON.stringify(["start", event.turn_id, event.started_at]),
          );
          break;
        }
        case "user_message":
          message(event.message);
          break;
        case "task_complete":
          requireLocal(
            turn?.messages.length &&
              event.turn_id === turn.id &&
              (event.root_turn_id == null || event.root_turn_id === turn.id) &&
              event.started_at === turn.startedAt &&
              seconds(event.completed_at) &&
              event.completed_at >= turn.startedAt,
          );
          turn.completedAt = event.completed_at;
          turn.status = "completed";
          if (typeof event.last_agent_message === "string")
            turn.handoff = preview(event.last_agent_message, 80);
          digest.update(
            JSON.stringify([
              "complete",
              event.completed_at,
              event.last_agent_message,
            ]),
          );
          turn = undefined;
          break;
      }
    }
    requireLocal(
      turns.length &&
        (!turn || turn.messages.length) &&
        sameFile(expected, await file.stat({ bigint: true })),
    );
    return { token: digest.digest("hex").slice(0, 24), turns };
  } finally {
    await file.close();
  }
}

export async function readLocalEffort() {
  const threadId = process.env.CODEX_THREAD_ID;
  requireLocal(uuid.test(threadId));
  const home = codexHome();
  const indexed = await indexedRollout(home, threadId);
  const rollout = resolveRollout(home, indexed, threadId);
  const snapshot = await localTurns(rollout, threadId);
  requireLocal((await indexedRollout(home, threadId)) === indexed);
  const current = resolveRollout(home, indexed, threadId);
  requireLocal(
    rollout.path === current.path && sameFile(rollout.file, current.file),
  );
  return { threadId, ...snapshot };
}

export function orient({ token, turns }) {
  return {
    token,
    turns: turns.map((turn, index) => [
      index + 1,
      turn.startedAt,
      turn.completedAt,
      turn.messages,
      turn.handoff,
    ]),
  };
}

export function selectLocal(snapshot, selection) {
  const { threadId, turns } = snapshot;
  const {
    timezone,
    session,
    work,
    closes = [],
    interruptions,
    manual,
  } = selection;
  requireLocal(
    Object.keys(selection).every((key) =>
      [
        "timezone",
        "session",
        "work",
        "closes",
        "interruptions",
        "manual",
      ].includes(key),
    ) &&
      Array.isArray(session) &&
      session.length === 2 &&
      Array.isArray(work) &&
      work.length <= maxTurns &&
      Array.isArray(closes) &&
      closes.length <= maxTurns,
  );
  const [start, end] = session;
  requireLocal(
    Number.isInteger(start) &&
      Number.isInteger(end) &&
      1 <= start &&
      start <= end &&
      end <= turns.length &&
      turns[start - 1].status === "completed",
  );
  const projection = turns.map(({ id, startedAt, completedAt, status }) => ({
    id,
    startedAt,
    completedAt,
    status,
  }));
  function index(ordinal) {
    requireLocal(
      Number.isInteger(ordinal) && start <= ordinal && ordinal <= end,
    );
    return ordinal - 1;
  }
  const deliveries = [];
  for (const range of work) {
    requireLocal(Array.isArray(range) && range.length === 4);
    const [activityId, from, to, mode] = range;
    requireLocal(
      typeof activityId === "string" &&
        from <= to &&
        ["guided", "review", "delivery"].includes(mode),
    );
    const first = index(from);
    const last = index(to);
    for (const turn of projection.slice(first, last + 1)) {
      requireLocal(
        turn.status === "completed" && turn.activityId === undefined,
      );
      turn.activityId = activityId;
      if (mode === "guided") turn.guided = true;
    }
    if (mode === "delivery")
      deliveries.push({
        activityId,
        startTurnId: projection[first].id,
        endTurnId: projection[last].id,
      });
  }
  for (const transition of closes) {
    requireLocal(Array.isArray(transition) && transition.length === 2);
    const [activityId, ordinal] = transition;
    const turn = projection[index(ordinal)];
    requireLocal(typeof activityId === "string" && turn.closes === undefined);
    turn.closes = activityId;
  }
  return {
    threadId,
    timezone,
    sessionStartTurnId: projection[start - 1].id,
    sessionEndTurnId: projection[end - 1].id,
    turns: projection,
    deliveries,
    interruptions,
    manual,
  };
}
