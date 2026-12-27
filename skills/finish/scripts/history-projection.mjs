import { lstatSync, readdirSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ownedFile, readFlags, sameFile, uuid } from "./local-effort.mjs";

const projectionName = "thread_history_1.sqlite";
const messageKinds = "('userMessage', 'agentMessage')";
const pageSize = 20;
const maxItemBytes = 64 * 1024;

function requireProjection(condition) {
  if (!condition) throw new Error("HISTORY_PROJECTION_UNAVAILABLE");
}

function quiescentSidecars(path) {
  requireProjection(!lstatSync(`${path}-journal`, { throwIfNoEntry: false }));
  const wal = lstatSync(`${path}-wal`, { throwIfNoEntry: false });
  if (wal) requireProjection(ownedFile(`${path}-wal`).size === 0n);
  if (lstatSync(`${path}-shm`, { throwIfNoEntry: false })) {
    ownedFile(`${path}-shm`);
  }
  return Boolean(wal);
}

async function withCheckpointedDatabase(path, inspect) {
  const wal = quiescentSidecars(path);
  const expected = ownedFile(path);
  const probe = await open(path, readFlags);
  try {
    const header = Buffer.alloc(20);
    const { bytesRead } = await probe.read(header, 0, header.length, 0);
    requireProjection(
      bytesRead === header.length &&
        header.subarray(0, 16).equals(Buffer.from("SQLite format 3\0")) &&
        [1, 2].includes(header[18]) &&
        header[19] === header[18] &&
        (!wal || header[18] === 2) &&
        sameFile(expected, await probe.stat({ bigint: true })),
    );
    const { DatabaseSync } = await import("node:sqlite");
    // A checkpointed WAL database without live WAL bytes needs immutable mode
    // to open without creating or touching SQLite sidecars.
    const immutable = header[18] === 2 ? "&immutable=1" : "";
    const db = new DatabaseSync(
      `${pathToFileURL(path).href}?mode=ro${immutable}`,
      {
        readOnly: true,
        allowExtension: false,
      },
    );
    let result;
    try {
      db.exec(
        "PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-4096",
      );
      result = inspect(db);
    } finally {
      db.close();
    }
    requireProjection(
      quiescentSidecars(path) === wal &&
        sameFile(expected, ownedFile(path)) &&
        sameFile(expected, await probe.stat({ bigint: true })),
    );
    return result;
  } finally {
    await probe.close();
  }
}

export function withCheckpointedHistoryIndex(home, inspect) {
  const databases = readdirSync(home).filter((name) =>
    /^state_\d+\.sqlite$/u.test(name),
  );
  requireProjection(databases.length === 1);
  return withCheckpointedDatabase(join(home, databases[0]), inspect);
}

export async function withProjection(home, inspect) {
  const databases = readdirSync(home).filter((name) =>
    /^thread_history_\d+\.sqlite$/u.test(name),
  );
  requireProjection(databases.length === 1 && databases[0] === projectionName);
  return withCheckpointedDatabase(join(home, projectionName), (db) => {
    requireProjection(
      db.prepare("PRAGMA main.table_list('thread_items')").get()?.type ===
        "table",
    );
    const fields = db.prepare("PRAGMA main.table_info('thread_items')").all();
    for (const [name, type] of [
      ["thread_id", "TEXT"],
      ["turn_id", "TEXT"],
      ["item_id", "TEXT"],
      ["item_type", "TEXT"],
      ["item_json", "TEXT"],
      ["rollout_ordinal", "INTEGER"],
    ]) {
      requireProjection(
        fields.some((field) => field.name === name && field.type === type),
      );
    }
    requireProjection(
      db
        .prepare("PRAGMA main.index_list('thread_items')")
        .all()
        .some(
          (index) =>
            index.name === "idx_thread_items_page" &&
            index.unique === 1 &&
            index.partial === 0,
        ) &&
        db
          .prepare("PRAGMA main.index_xinfo('idx_thread_items_page')")
          .all()
          .filter(({ key }) => key === 1)
          .map(({ name, coll }) => `${name}:${coll}`)
          .join(",") === "thread_id:BINARY,rollout_ordinal:BINARY",
    );
    return inspect(db);
  });
}

export function projectionStatuses(db, threadIds) {
  const hasMessages = db.prepare(
    `SELECT 1 FROM thread_items WHERE thread_id COLLATE BINARY = ? AND item_type COLLATE BINARY IN ${messageKinds} LIMIT 1`,
  );
  return new Map(
    threadIds.map((id) => [id, hasMessages.get(id) ? "present" : "absent"]),
  );
}

function messageText(row) {
  if (!(row.item_json instanceof Uint8Array)) return undefined;
  let item;
  try {
    item = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(row.item_json),
    );
  } catch {
    return undefined;
  }
  if (item?.type !== row.item_type || item.id !== row.item_id) return undefined;

  if (row.item_type === "agentMessage") {
    if (
      !["commentary", "final_answer"].includes(item.phase) ||
      typeof item.text !== "string" ||
      item.delivery !== null
    ) {
      return undefined;
    }
    return { role: "assistant", phase: item.phase, text: item.text };
  }

  if (!Array.isArray(item.content) || typeof item.clientId !== "string") {
    return undefined;
  }
  const text = item.content
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text);
  if (!text.length) return undefined;
  return {
    role: "user",
    text: text.join("\n"),
    omittedParts: item.content.length - text.length,
  };
}

export function projectionPage(db, threadId, after) {
  const rows = db
    .prepare(
      `SELECT turn_id, item_id, item_type, rollout_ordinal,
        CASE WHEN typeof(item_json) = 'text' AND length(CAST(item_json AS BLOB)) <= ?
          THEN CAST(item_json AS BLOB) END AS item_json
      FROM thread_items
      WHERE thread_id COLLATE BINARY = ? AND item_type COLLATE BINARY IN ${messageKinds} AND rollout_ordinal > ?
      ORDER BY rollout_ordinal LIMIT ?`,
    )
    .all(maxItemBytes, threadId, after, pageSize + 1);
  for (const [index, row] of rows.entries()) {
    requireProjection(
      Number.isSafeInteger(row.rollout_ordinal) &&
        row.rollout_ordinal > (rows[index - 1]?.rollout_ordinal ?? after) &&
        typeof row.turn_id === "string" &&
        uuid.test(row.turn_id) &&
        typeof row.item_id === "string" &&
        row.item_id.length > 0 &&
        row.item_id.length <= 128,
    );
  }
  const page = rows.slice(0, pageSize);
  const messages = [];
  for (const row of page) {
    const message = messageText(row);
    if (message) messages.push({ ordinal: row.rollout_ordinal, ...message });
  }
  return {
    evidence: "projection-only",
    messages,
    omits: [
      "tool and reasoning items",
      "attachment and annotation metadata",
      "clock evidence",
    ],
    omittedItems: page.length - messages.length,
    nextAfter: rows.length > pageSize ? page.at(-1).rollout_ordinal : null,
  };
}
