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
