import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  access,
  appendFile,
  chmod,
  cp,
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type TestContext, test } from "node:test";
import { constants as zstd, zstdCompressSync } from "node:zlib";

const threadId = "01abc000-0000-7000-8000-000000000000";
const start = 1_800_000_000;
const turnId = (index: number) => `01abc000-0000-7000-8000-00000000000${index}`;
const event = (type: string, fields = {}) => ({
  type: "event_msg",
  payload: { type, ...fields },
});
const message = (text: string) => ({
  type: "response_item",
  payload: {
    type: "message",
    role: "user",
    content: [{ type: "input_text", text }],
  },
});
const meta = { type: "session_meta", payload: { id: threadId } };
const jsonl = (...rows: object[]) =>
  `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;

function syntheticTurn(index: number, note: string, final?: string) {
  const id = turnId(index);
  const startedAt = start + index * 100;
  return [
    event("task_started", {
      turn_id: id,
      root_turn_id: id,
      turn_attribution: {
        turn_id: id,
        turn_trigger: "composer",
        parent_turn_id: null,
      },
      started_at: startedAt,
    }),
    message(note),
    ...(final
      ? [
          event("task_complete", {
            turn_id: id,
            started_at: startedAt,
            completed_at: startedAt + 20,
            last_agent_message: final,
          }),
        ]
      : []),
  ];
}

async function fixture(t: TestContext, transcript: string) {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "finish-local-effort-")),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = join(directory, "codex");
  const rollout = join(
    home,
    "sessions/2026/12/27",
    `rollout-2026-12-27T17-00-00-${threadId}.jsonl`,
  );
  await mkdir(dirname(rollout), { recursive: true });
  await writeFile(rollout, transcript);
  const script = join(directory, "installed", "effort.mjs");
  await cp("skills/finish/scripts", dirname(script), { recursive: true });
  const database = join(home, "state_5.sqlite");
  function index(path: string, wal = false) {
    const db = new DatabaseSync(database);
    if (wal) db.exec("PRAGMA journal_mode = WAL");
    db.exec(
      "CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, rollout_path TEXT)",
    );
    db.prepare("INSERT OR REPLACE INTO threads VALUES (?, ?)").run(
      threadId,
      path,
    );
    return db;
  }
  index(rollout).close();
  function run(
    args: string[],
    input?: object,
    path = process.env.PATH,
    executable = script,
  ) {
    return spawnSync(
      process.execPath,
      ["--disable-warning=ExperimentalWarning", executable, ...args],
      {
        env: {
          ...process.env,
          CODEX_HOME: home,
          CODEX_THREAD_ID: threadId,
          PATH: path,
        },
        input: input === undefined ? undefined : JSON.stringify(input),
        encoding: "utf8",
        timeout: 3_000,
      },
    );
  }
  const history = (args: string[]) =>
    run(args, undefined, undefined, join(dirname(script), "history.mjs"));
  return { database, home, rollout, index, run, history };
}

test("copied Finish reconstructs reviewed turn ranges and keeps pause and delivery evidence", async (t) => {
  const transcript = jsonl(
    meta,
    ...syntheticTurn(1, "Begin practice", "First example"),
    ...syntheticTurn(2, "Continue practice", "Second example"),
    ...syntheticTurn(3, "Take a break", "Paused"),
    ...syntheticTurn(4, "Render the summary", "Summary delivered"),
    ...syntheticTurn(5, "Begin closeout"),
    message("Original start and end still apply"),
    {
      type: "response_item",
      payload: { type: "function_call_output", output: "private tool content" },
    },
  );
  const { database, home, rollout, index, run } = await fixture(t, transcript);
  const writer = index(rollout, true);
  t.after(() => writer.close());
  const paths = [database, `${database}-wal`];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  const names = (await readdir(home)).sort();
  const seen = run(["local"]);
  assert.equal(seen.status, 0, seen.stderr);
  assert.doesNotMatch(seen.stdout, /private tool content|01abc000/u);
  const { token, turns } = JSON.parse(seen.stdout);
  assert.deepEqual(turns[2], [
    3,
    start + 300,
    start + 320,
    ["Take a break"],
    "Paused",
  ]);
  assert.deepEqual(turns[4], [
    5,
    start + 500,
    null,
    ["Begin closeout", "Original start and end still apply"],
    "",
  ]);
  const selection = {
    timezone: "Asia/Singapore",
    session: [1, 5],
    work: [
      ["lesson", 1, 2, "guided"],
      ["artifact", 4, 4, "delivery"],
    ],
    closes: [["lesson", 3]],
  };
  const extra = jsonl({
    type: "response_item",
    payload: { type: "function_call", name: "tools.grown" },
  });
  await appendFile(rollout, extra);
  const local = run(["local", token], selection);
  assert.equal(local.status, 0, local.stderr);
  const exact = run([], {
    threadId,
    timezone: selection.timezone,
    sessionStartTurnId: turnId(1),
    sessionEndTurnId: turnId(5),
    turns: [
      {
        id: turnId(1),
        status: "completed",
        startedAt: start + 100,
        completedAt: start + 120,
        activityId: "lesson",
        guided: true,
      },
      {
        id: turnId(2),
        status: "completed",
        startedAt: start + 200,
        completedAt: start + 220,
        activityId: "lesson",
        guided: true,
      },
      {
        id: turnId(3),
        status: "completed",
        startedAt: start + 300,
        completedAt: start + 320,
        closes: "lesson",
      },
      {
        id: turnId(4),
        status: "completed",
        startedAt: start + 400,
        completedAt: start + 420,
        activityId: "artifact",
      },
      {
        id: turnId(5),
        status: "inProgress",
        startedAt: start + 500,
        completedAt: null,
      },
    ],
    deliveries: [
      { activityId: "artifact", startTurnId: turnId(4), endTurnId: turnId(4) },
    ],
  });
  assert.equal(exact.status, 0, exact.stderr);
  assert.equal(local.stdout, exact.stdout);
  const [{ actual: artifact }, { actual: lesson }] = JSON.parse(
    local.stdout,
  ).activities;
  assert.equal(artifact.kind, "measured");
  assert.equal(lesson.kind, "estimated");
  assert.equal(
    lesson.basis.anchors.at(-1).end,
    new Date((start + 300) * 1_000).toISOString(),
  );
  assert.deepEqual((await readdir(home)).sort(), names);
  assert.deepEqual(
    await Promise.all(paths.map((path) => readFile(path))),
    before,
  );
  assert.equal(await readFile(rollout, "utf8"), transcript + extra);

  const active = run(["local", token], {
    ...selection,
    work: [["artifact", 5, 5, "delivery"]],
  });
  assert.equal(active.status, 1);
  await appendFile(
    rollout,
    jsonl(
      event("task_complete", {
        turn_id: turnId(5),
        started_at: start + 500,
        completed_at: start + 520,
      }),
    ),
  );
  const changed = run(["local", token], selection);
  assert.equal(changed.status, 1);
  assert.equal(changed.stdout, "");
  assert.equal(JSON.parse(changed.stderr).error, "LOCAL_EVIDENCE_CHANGED");
});

test("copied Finish parks unsafe local rollouts before releasing excerpts", async (t) => {
  const transcript = jsonl(
    meta,
    ...syntheticTurn(1, "private synthetic message", "Done"),
  );
  const { home, rollout, index, run } = await fixture(t, transcript);
  function refused() {
    const response = run(["local"]);
    assert.equal(response.status, 1, response.stderr);
    assert.equal(response.stdout, "");
    assert.equal(response.stderr, '{"error":"LOCAL_EVIDENCE_UNAVAILABLE"}\n');
  }
  for (const bad of [
    jsonl(
      { ...meta, payload: { id: turnId(1) } },
      ...syntheticTurn(1, "Private", "Done"),
    ),
    jsonl(
      {
        ...meta,
        payload: { id: threadId, history_base: { thread_id: turnId(2) } },
      },
      ...syntheticTurn(1, "Incomplete lineage", "Done"),
    ),
    `${transcript}{invalid}\n`,
    transcript.trimEnd(),
    transcript + jsonl({ type: "compacted", payload: {} }),
    transcript + jsonl(event("turn_aborted", { turn_id: turnId(1) })),
    transcript + jsonl(...syntheticTurn(1, "Duplicate", "Done")),
    transcript +
      jsonl(
        ...syntheticTurn(2, "Still active"),
        ...syntheticTurn(3, "Overlapping", "Done"),
      ),
  ]) {
    await writeFile(rollout, bad);
    refused();
  }
  await writeFile(rollout, transcript);
  await chmod(rollout, 0o666);
  refused();
  await chmod(rollout, 0o600);
  const outside = join(dirname(home), "outside.jsonl");
  await rename(rollout, outside);
  await symlink(outside, rollout);
  refused();
  await rm(rollout);
  await link(outside, rollout);
  refused();
  await rm(rollout);
  await rename(outside, `${rollout}.zst`);
  refused();
  await rename(`${rollout}.zst`, rollout);
  await writeFile(join(home, "state_6.sqlite"), "");
  refused();
  await rm(join(home, "state_6.sqlite"));
  index(outside).close();
  refused();
  index(rollout, true).close();
  const before = (await readdir(home)).sort();
  assert.ok(
    !before.some((name) => name.endsWith("-wal") || name.endsWith("-shm")),
  );
  refused();
  assert.deepEqual((await readdir(home)).sort(), before);
});

test("copied Finish groups multipart user evidence and refuses malformed UTF-8", async (t) => {
  const parts = ["Synthetic �", "second", "third", "fourth", "fifth"];
  const [opened, , completed] = syntheticTurn(1, "unused", "Done");
  assert.ok(opened && completed);
  const transcript = jsonl(
    meta,
    opened,
    {
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        content: [
          ...parts.map((text) => ({ type: "input_text", text })),
          { type: "input_image", image_url: "private synthetic attachment" },
        ],
      },
    },
    completed,
  );
  const { rollout, run } = await fixture(t, transcript);
  const seen = run(["local"]);
  assert.equal(seen.status, 0, seen.stderr);
  assert.deepEqual(JSON.parse(seen.stdout).turns[0][3], [
    `${parts.join(" ")} [image]`,
  ]);
  assert.doesNotMatch(seen.stdout, /private synthetic attachment/u);

  const steering = jsonl(
    meta,
    opened,
    message("Leave Q2"),
    event("user_message", { message: "Leave Q2" }),
    message("Solve Q2"),
  );
  await writeFile(rollout, steering);
  const prior = JSON.parse(run(["local"]).stdout);
  assert.deepEqual(prior.turns[0][3], ["Leave Q2", "Solve Q2"]);
  await appendFile(rollout, jsonl(message("Leave Q2")));
  const updated = JSON.parse(run(["local"]).stdout);
  assert.deepEqual(updated.turns[0][3], ["Leave Q2", "Solve Q2", "Leave Q2"]);
  assert.notEqual(updated.token, prior.token);

  const bytes = Buffer.from(transcript);
  bytes[bytes.indexOf("�")] = 255;
  await writeFile(rollout, bytes);
  const invalid = run(["local"]);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assert.equal(JSON.parse(invalid.stderr).error, "LOCAL_EVIDENCE_UNAVAILABLE");
});

test("copied Finish checks compressed rollout evidence against decoder availability", async (t) => {
  const transcript = jsonl(meta, ...syntheticTurn(1, "Synthetic task", "Done"));
  const { home, rollout, index, run } = await fixture(t, transcript);
  const selection = {
    timezone: "Asia/Singapore",
    session: [1, 1],
    work: [["task", 1, 1, "delivery"]],
  };
  const orientation = JSON.parse(run(["local"]).stdout);
  const ordinary = run(["local", orientation.token], selection);
  assert.equal(ordinary.status, 0, ordinary.stderr);

  const archive = join(home, "archived_sessions", basename(rollout));
  const compressed = `${archive}.zst`;
  await mkdir(dirname(archive));
  await rm(rollout);
  const bytes = zstdCompressSync(Buffer.from(transcript), {
    params: { [zstd.ZSTD_c_checksumFlag]: 1 },
  });
  await writeFile(compressed, bytes);

  const shadow = join(dirname(home), "shadow");
  await mkdir(shadow);
  await writeFile(join(shadow, "zstd"), "#!/bin/sh\nexit 99\n", {
    mode: 0o700,
  });
  const decoder =
    process.platform === "darwin" ? "/opt/homebrew/bin/zstd" : "/usr/bin/zstd";
  const available = await access(decoder).then(
    () => true,
    () => false,
  );
  t.diagnostic(
    available
      ? "Trusted decoder replay"
      : "Decoder unavailable, verifying refusal",
  );
  function inspect() {
    return run(["local"], undefined, shadow);
  }
  function refused() {
    const result = inspect();
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(JSON.parse(result.stderr).error, "LOCAL_EVIDENCE_UNAVAILABLE");
  }
  for (const path of [archive, compressed]) {
    index(path).close();
    if (!available) {
      refused();
      continue;
    }
    const seen = inspect();
    assert.equal(seen.status, 0, seen.stderr);
    const parsed = JSON.parse(seen.stdout);
    assert.deepEqual(parsed.turns, orientation.turns);
    const replay = run(["local", parsed.token], selection, shadow);
    assert.equal(replay.status, 0, replay.stderr);
    assert.equal(replay.stdout, ordinary.stdout);
  }
  await writeFile(compressed, bytes.subarray(0, -1));
  refused();
  await writeFile(
    compressed,
    Buffer.concat([bytes, Buffer.from("trailing bytes")]),
  );
  refused();
  await writeFile(compressed, bytes);
  await writeFile(archive, transcript);
  refused();
  await rm(archive);
  await rename(compressed, archive);
  await symlink(archive, compressed);
  refused();
});

test("installed history separates archive state, unavailable files and background work by project", async (t) => {
  const { database, home, rollout, history } = await fixture(t, "private text");
  const moduleScope = "Modules/Y9S1/ZX1234";
  const cwd = join(home, moduleScope);
  const archive = join(
    home,
    "archived_sessions",
    basename(rollout).replace(threadId, `${turnId(1)}_${turnId(2)}`),
  );
  await mkdir(dirname(archive));
  await writeFile(`${archive}.zst`, "not a transcript");
  const db = new DatabaseSync(database);
  db.exec(`ALTER TABLE threads ADD COLUMN cwd TEXT;
    ALTER TABLE threads ADD COLUMN archived INTEGER DEFAULT 0;
    ALTER TABLE threads ADD COLUMN source TEXT DEFAULT 'vscode';
    ALTER TABLE threads ADD COLUMN agent_path TEXT;`);
  db.prepare("UPDATE threads SET cwd = ?").run(join(cwd, "work"));
  const add = db.prepare("INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?)");
  add.run(turnId(1), archive, cwd, 1, "cli", null);
  add.run(turnId(2), rollout, cwd, 0, "exec", null);
  add.run(turnId(3), rollout, `${cwd}B`, 0, "vscode", null);
  add.run(turnId(4), rollout, cwd, 0, "vscode", "/root/nested");
  add.run(turnId(5), rollout, cwd, 1, '{"subagent":{"thread_spawn":{}}}', null);
  const research = "Modules/Research/Discrete Shifts";
  const moved = archive.replace(turnId(1), turnId(6));
  await writeFile(moved, "private moved transcript");
  add.run(turnId(6), moved, join(home, research), 0, "vscode", "/root");
  db.close();

  const before = await readFile(database);
  const observed = history([moduleScope, moduleScope, research]);
  assert.equal(observed.status, 0, observed.stderr);
  assert.deepEqual(JSON.parse(observed.stdout), [
    {
      scope: moduleScope,
      matches: [
        {
          id: threadId,
          source: "vscode",
          archived: false,
          folder: "sessions",
          compressed: false,
        },
        {
          id: turnId(1),
          source: "cli",
          archived: true,
          folder: "archived_sessions",
          compressed: true,
        },
        {
          id: turnId(2),
          source: "exec",
          archived: false,
          folder: "unavailable",
          projection: "unavailable",
        },
      ],
    },
    {
      scope: research,
      matches: [
        {
          id: turnId(6),
          source: "vscode",
          archived: false,
          folder: "archived_sessions",
          compressed: false,
        },
      ],
    },
  ]);
  const broad = history(["Modules/Y9S1/.."]);
  assert.equal(broad.status, 1);
  assert.equal(broad.stdout, "");
  assert.deepEqual(await readFile(database), before);
});

test("compact installed history keeps audit candidates and counts background rows without their identities", async (t) => {
  const { database, home, rollout, history, run } = await fixture(
    t,
    jsonl(meta, ...syntheticTurn(1, "Private question", "Private response")),
  );
  const scope = "Modules/Y9S1/ZX1234";
  const research = "Modules/Research/Discrete Shifts";
  const cwd = join(home, scope);
  const db = new DatabaseSync(database);
  db.exec(`ALTER TABLE threads ADD COLUMN cwd TEXT;
    ALTER TABLE threads ADD COLUMN archived INTEGER DEFAULT 0;
    ALTER TABLE threads ADD COLUMN source TEXT DEFAULT 'vscode';
    ALTER TABLE threads ADD COLUMN agent_path TEXT;`);
  db.prepare("UPDATE threads SET cwd = ?").run(join(cwd, "workroom"));
  const add = db.prepare("INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?)");
  const archive = join(
    home,
    "archived_sessions",
    basename(rollout).replace(threadId, turnId(1)),
  );
  await mkdir(dirname(archive));
  await writeFile(`${archive}.zst`, "Private compressed transcript");
  add.run(turnId(1), archive, cwd, 1, "cli", null);
  add.run(turnId(2), rollout, cwd, 0, "private unknown source", null);
  add.run(turnId(3), rollout, cwd, 1, null, "/root");
  add.run(turnId(4), rollout, cwd, 1, '{"subagent":{"thread_spawn":{}}}', null);
  add.run(turnId(5), rollout, cwd, 0, "exec", "/root/nested");
  add.run(turnId(6), rollout, `${cwd}B`, 0, "vscode", null);
  for (let index = 0; index < 430; index++) {
    const suffix = index.toString(16).padStart(12, "0");
    add.run(`02abc000-0000-7000-8000-${suffix}`, rollout, cwd, 0, "exec", null);
  }
  db.close();

  const before = await readFile(database);
  const startedRaw = performance.now();
  const raw = history([scope, research]);
  const rawMs = performance.now() - startedRaw;
  const startedCompact = performance.now();
  const compact = history(["--compact", scope, scope, research]);
  const compactMs = performance.now() - startedCompact;
  assert.equal(raw.status, 0, raw.stderr);
  assert.equal(compact.status, 0, compact.stderr);
  const [rawScope] = JSON.parse(raw.stdout);
  assert.equal(rawScope.matches.length, 433);
  const result = JSON.parse(compact.stdout);
  assert.deepEqual(result, [
    {
      scope,
      counts: {
        total: 436,
        archived: 3,
        interactive: 2,
        exec: 430,
        delegated: 2,
        attached: 0,
        background: 0,
        unknown: 2,
      },
      matches: [
        ...rawScope.matches.slice(0, 3),
        {
          id: turnId(3),
          source: "other",
          archived: true,
          folder: "unavailable",
          projection: "unavailable",
        },
      ],
    },
    {
      scope: research,
      counts: {
        total: 0,
        archived: 0,
        interactive: 0,
        exec: 0,
        delegated: 0,
        attached: 0,
        background: 0,
        unknown: 0,
      },
      matches: [],
    },
  ]);
  assert.deepEqual(result[0]?.matches[1], {
    id: turnId(1),
    source: "cli",
    archived: true,
    folder: "archived_sessions",
    compressed: true,
  });
  assert.doesNotMatch(compact.stdout, /Private|private|workroom|02abc000/u);
  const rawBytes = Buffer.byteLength(raw.stdout);
  const compactBytes = Buffer.byteLength(compact.stdout);
  assert.ok(compactBytes < rawBytes / 10);
  t.diagnostic(
    `copied CLI stdout raw=${rawBytes} bytes compact=${compactBytes} bytes, one call each raw=${rawMs.toFixed(2)} ms compact=${compactMs.toFixed(2)} ms`,
  );
  assert.deepEqual(await readFile(database), before);
  for (const args of [["--compact"], ["--compact", "--recover", scope]]) {
    const refused = history(args);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, "");
  }

  const open = new DatabaseSync(database);
  open.exec("PRAGMA journal_mode=WAL; PRAGMA wal_checkpoint(TRUNCATE)");
  assert.equal(history(["--compact", scope, research]).stdout, compact.stdout);
  open.close();
  const names = (await readdir(home)).sort();
  assert.ok(!names.includes("state_5.sqlite-wal"));
  assert.ok(!names.includes("state_5.sqlite-shm"));
  const checkpointed = await readFile(database);
  assert.equal(history(["--compact", scope, research]).stdout, compact.stdout);
  assert.equal(history([scope]).status, 1);
  assert.equal(run(["local"]).status, 1);
  assert.deepEqual((await readdir(home)).sort(), names);

  const wal = `${database}-wal`;
  await writeFile(wal, "pending WAL without SHM");
  const refused = history(["--compact", scope]);
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, "");
  assert.match(refused.stderr, /History index unavailable/u);
  assert.equal(await readFile(wal, "utf8"), "pending WAL without SHM");
  assert.deepEqual(await readFile(database), checkpointed);
});

async function projectionFixture(
  t: TestContext,
  collation: "BINARY" | "RTRIM" = "BINARY",
) {
  const { database, home, rollout, history } = await fixture(t, "available");
  const scope = "Modules/Research/Discrete Shifts";
  const root = join(home, "historical drive alias", scope);
  const cwd = join(root, "proofs");
  const archive = join(home, "archived_sessions", basename(rollout));
  const path = join(home, "thread_history_1.sqlite");
  await mkdir(dirname(archive));
  const state = new DatabaseSync(database);
  state.exec(`PRAGMA journal_mode = WAL;
    ALTER TABLE threads ADD COLUMN cwd TEXT;
    ALTER TABLE threads ADD COLUMN archived INTEGER DEFAULT 1;
    ALTER TABLE threads ADD COLUMN source TEXT DEFAULT 'vscode';
    ALTER TABLE threads ADD COLUMN agent_path TEXT;
    ALTER TABLE threads ADD COLUMN thread_source TEXT DEFAULT 'user';
    ALTER TABLE threads ADD COLUMN attached_thread_parent_id TEXT;`);
  state
    .prepare("UPDATE threads SET cwd = ?, rollout_path = ?")
    .run(cwd, archive);
  state.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  t.after(() => state.close());
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE thread_items (
      thread_id TEXT COLLATE ${collation} NOT NULL, turn_id TEXT NOT NULL, item_id TEXT NOT NULL,
      rollout_ordinal INTEGER NOT NULL, item_json TEXT NOT NULL, item_type TEXT NOT NULL,
      PRIMARY KEY (thread_id, turn_id, item_id)
    );
    CREATE UNIQUE INDEX idx_thread_items_page ON thread_items(thread_id, rollout_ordinal);`);
  function add(ordinal: number, kind: string, body: object, id = threadId) {
    const itemId = `message-${ordinal}`;
    db.prepare("INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?)").run(
      id,
      turnId(1),
      itemId,
      ordinal,
      JSON.stringify({ type: kind, id: itemId, ...body }),
      kind,
    );
  }
  const learner = (ordinal: number, text: string, id?: string) =>
    add(
      ordinal,
      "userMessage",
      {
        clientId: "composer",
        content: [
          {
            type: "text",
            text,
            text_elements: [{ source: "private annotation" }],
          },
          { type: "localImage", path: "private attachment" },
        ],
      },
      id,
    );
  function recover(...extra: string[]) {
    return history(["--recover", scope, root, threadId, ...extra]);
  }
  return {
    database,
    state,
    home,
    history,
    scope,
    root,
    archive,
    path,
    db,
    add,
    learner,
    recover,
  };
}

test("installed history recovers bounded ordered text from a missing archived projection", async (t) => {
  const { database, home, history, scope, path, db, add, learner, recover } =
    await projectionFixture(t);
  learner(1, "Begin audit");
  add(2, "reasoning", { text: "private reasoning" });
  add(3, "mcpToolCall", { text: "private tool output" });
  add(4, "agentMessage", {
    phase: "commentary",
    text: "First response",
    delivery: null,
    memoryCitation: { source: "private memory" },
  });
  add(5, "agentMessage", {
    type: "reasoning",
    phase: "commentary",
    text: "private forged type",
    delivery: null,
  });
  add(6, "agentMessage", {
    phase: "final_answer",
    text: "private delegated delivery",
    delivery: { from: "delegate" },
  });
  learner(7, "private different thread", turnId(8));
  for (let ordinal = 8; ordinal < 29; ordinal += 1) {
    learner(ordinal, `Follow-up ${ordinal}`);
  }
  add(29, "agentMessage", {
    phase: "final_answer",
    text: "Complete",
    delivery: null,
  });
  learner(30, "private oversized".repeat(65_536 / 4));
  db.close();

  const names = (await readdir(home)).sort();
  const before = await Promise.all([readFile(path), readFile(database)]);
  const metadata = history([scope]);
  assert.equal(metadata.status, 0, metadata.stderr);
  assert.deepEqual(JSON.parse(metadata.stdout)[0].matches, [
    {
      id: threadId,
      source: "vscode",
      archived: true,
      folder: "unavailable",
      projection: "present",
    },
  ]);
  assert.doesNotMatch(
    metadata.stdout,
    /Begin audit|First response|message|private/u,
  );

  const compact = history(["--compact", scope]);
  assert.equal(compact.status, 0, compact.stderr);
  assert.deepEqual(
    JSON.parse(compact.stdout)[0].matches,
    JSON.parse(metadata.stdout)[0].matches,
  );
  assert.doesNotMatch(
    compact.stdout,
    /Begin audit|First response|message|private/u,
  );

  const stateSidecars = [`${database}-wal`, `${database}-shm`];
  const stateBefore = await Promise.all(
    stateSidecars.map((file) => readFile(file)),
  );
  const first = recover();
  assert.equal(first.status, 0, first.stderr);
  const page = JSON.parse(first.stdout);
  assert.equal(page.evidence, "projection-only");
  assert.equal(page.projection, "present");
  assert.equal(page.archived, true);
  assert.equal(page.nextAfter, 23);
  assert.equal(page.omittedItems, 2);
  assert.deepEqual(page.messages.slice(0, 2), [
    { ordinal: 1, role: "user", text: "Begin audit", omittedParts: 1 },
    {
      ordinal: 4,
      role: "assistant",
      phase: "commentary",
      text: "First response",
    },
  ]);
  const second = recover(String(page.nextAfter));
  assert.equal(second.status, 0, second.stderr);
  const tail = JSON.parse(second.stdout);
  assert.equal(tail.nextAfter, null);
  assert.equal(tail.omittedItems, 1);
  assert.deepEqual(tail.messages.at(-1), {
    ordinal: 29,
    role: "assistant",
    phase: "final_answer",
    text: "Complete",
  });
  assert.deepEqual(
    [...page.messages, ...tail.messages].map(({ ordinal }) => ordinal),
    [1, 4, ...Array.from({ length: 22 }, (_, index) => index + 8)],
  );
  assert.doesNotMatch(
    first.stdout + second.stdout,
    /private|started_at|turn_id/u,
  );
  assert.deepEqual((await readdir(home)).sort(), names);
  assert.deepEqual(
    await Promise.all([readFile(path), readFile(database)]),
    before,
  );
  assert.deepEqual(
    await Promise.all(stateSidecars.map((file) => readFile(file))),
    stateBefore,
  );
});

test("compact history distinguishes background and attached editor rows from user sessions", async (t) => {
  const { state, db, scope, history } = await projectionFixture(t);
  db.close();
  const insert = state.prepare(`INSERT INTO threads
    (id, cwd, source, rollout_path, thread_source, attached_thread_parent_id)
    SELECT ?, cwd, source, rollout_path, ?, ? FROM threads WHERE id = ?`);
  insert.run(turnId(2), "background", null, threadId);
  insert.run(turnId(3), "user", threadId, threadId);
  insert.run(turnId(4), "unrecognized", null, threadId);
  insert.run(turnId(5), "background", threadId, threadId);
  insert.run(turnId(6), "user", turnId(7), threadId);
  insert.run(turnId(8), "user", threadId, threadId);
  state
    .prepare("UPDATE threads SET cwd = ? WHERE id = ?")
    .run(join("/another/workspace", scope, "notes"), turnId(8));
  state.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const result = history(["--compact", scope]);
  assert.equal(result.status, 0, result.stderr);
  const [summary] = JSON.parse(result.stdout);
  assert.equal(summary.counts.interactive, 1);
  assert.equal(summary.counts.attached, 3);
  assert.equal(summary.counts.background, 2);
  assert.deepEqual(summary.companions, [
    { id: turnId(3), archived: true, parentId: threadId },
    { id: turnId(6), archived: true },
    { id: turnId(8), archived: true },
  ]);
  assert.equal(summary.counts.unknown, 1);
  assert.deepEqual(
    Object.fromEntries(
      summary.matches.map(({ id, source }: { id: string; source: string }) => [
        id,
        source,
      ]),
    ),
    { [threadId]: "vscode", [turnId(4)]: "other" },
  );
});

test("installed history refuses projection for wrong, linked, delegated or available targets", async (t) => {
  const { state, home, history, scope, root, archive, db, learner, recover } =
    await projectionFixture(t);
  learner(1, "private projected text");
  db.close();
  function refused(result = recover()) {
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private|\.sqlite/u);
  }
  refused(
    history([
      "--recover",
      scope,
      join(home, "unrelated copy", scope),
      threadId,
    ]),
  );
  refused(history(["--recover", scope, root, turnId(2)]));
  refused(history(["--recover", scope, root, threadId, scope]));
  refused(recover("Infinity"));
  await mkdir(dirname(root), { recursive: true });
  await mkdir(join(home, "other"), { recursive: true });
  await symlink(join(home, "other"), root);
  refused();
  await rm(root);
  for (const [update, value] of [
    ["agent_path", "/root/delegate"],
    ["source", '{"subagent":{"thread_spawn":{}}}'],
    ["source", "exec"],
    ["thread_source", "background"],
    ["attached_thread_parent_id", turnId(4)],
    ["cwd", join(`${root} copied`, "proofs")],
  ] as const) {
    const reset = state
      .prepare(`SELECT ${update} AS value FROM threads`)
      .get()?.value;
    state.prepare(`UPDATE threads SET ${update} = ?`).run(value);
    state.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    refused();
    state.prepare(`UPDATE threads SET ${update} = ?`).run(reset ?? null);
  }
  state.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  await writeFile(archive, "private real archive");
  refused();
  const observed = history([scope]);
  assert.equal(observed.status, 0, observed.stderr);
  assert.deepEqual(JSON.parse(observed.stdout)[0].matches, [
    {
      id: threadId,
      source: "vscode",
      archived: true,
      folder: "archived_sessions",
      compressed: false,
    },
  ]);
  await rename(archive, `${archive}.moved`);
  await symlink(`${archive}.moved`, archive);
  refused();
});

test("installed history distinguishes absent projected text from storage and schema gaps", async (t) => {
  const { home, state, history, scope, path, db, add, recover } =
    await projectionFixture(t);
  add(1, "reasoning", { text: "private reasoning" });
  function refused() {
    const result = recover();
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /History projection unavailable/u);
  }
  function status() {
    const result = history([scope]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout)[0].matches[0].projection;
  }
  assert.equal(status(), "unavailable");
  db.close();
  assert.equal(status(), "absent");
  assert.deepEqual(JSON.parse(recover().stdout).messages, []);
  state.exec("UPDATE threads SET archived = 0");
  refused();
  state.exec(
    "UPDATE threads SET archived = 1; PRAGMA wal_checkpoint(TRUNCATE)",
  );
  await rename(path, `${path}.moved`);
  await symlink(`${path}.moved`, path);
  assert.equal(status(), "unavailable");
  refused();
  await rm(path);
  await rename(`${path}.moved`, path);
  const before = await readFile(path);
  await writeFile(`${path}-journal`, "hot rollback");
  assert.equal(status(), "unavailable");
  assert.deepEqual(await readFile(path), before);
  await rm(`${path}-journal`);
  const unknown = new DatabaseSync(path);
  unknown.exec("DROP INDEX idx_thread_items_page");
  unknown.close();
  assert.equal(status(), "unavailable");
  refused();
  assert.ok(!(await readdir(home)).includes(`${basename(path)}-wal`));
});

test("installed history refuses a projection index that conflates different thread IDs", async (t) => {
  const { db, learner, history, scope, recover } = await projectionFixture(
    t,
    "RTRIM",
  );
  learner(1, "Adjacent thread", `${threadId} `);
  db.close();
  const inventory = history([scope]);
  assert.equal(inventory.status, 0, inventory.stderr);
  assert.equal(
    JSON.parse(inventory.stdout)[0].matches[0].projection,
    "unavailable",
  );
  const page = recover();
  assert.equal(page.status, 1);
  assert.equal(page.stdout, "");
});
