import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const stamp = "2026-01-02T03:04:05Z";
const moduleRoot = "/synthetic/Modules/Y9S1/ZZ9999";
const threadId = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const active = threadId(1);
const archived = threadId(2);
const worker = threadId(3);
const unindexed = threadId(4);
const independent = threadId(5);
const hiddenWorkerText = "Synthetic hidden worker text";
const injectedText = "Synthetic unrelated context";
const toolOutput = "Synthetic tool output";
const unindexedText = "Synthetic unindexed text";

function rollout(id: string, question: string, answer: string) {
  const message = (role: string, type: string, text: string) => ({
    type: "message",
    role,
    content: [{ type, text }],
  });
  const record = (type: string, payload: object) =>
    JSON.stringify({ type, timestamp: stamp, payload });
  return [
    record("session_meta", { id, source: "vscode", cwd: moduleRoot }),
    record(
      "response_item",
      message(
        "user",
        "input_text",
        `Side conversation boundary.\n\nEverything before ${injectedText}`,
      ),
    ),
    record("event_msg", { type: "task_started", turn_id: id }),
    record("response_item", message("user", "input_text", question)),
    record(
      "response_item",
      message("user", "input_text", `<skill>${injectedText}`),
    ),
    record(
      "response_item",
      message(
        "user",
        "input_text",
        `<codex_internal_context type='goal'>${injectedText}`,
      ),
    ),
    record(
      "response_item",
      message("user", "input_text", `<environment_context> ${injectedText}`),
    ),
    record("response_item", {
      type: "function_call_output",
      output: toolOutput,
    }),
    record("response_item", {
      ...message(
        "assistant",
        "output_text",
        `${answer}<oai-mem-citation>${injectedText}</oai-mem-citation>`,
      ),
      phase: "final_answer",
    }),
    record("event_msg", { type: "task_complete", turn_id: id }),
    "",
  ].join("\n");
}

function fixtureProfile(
  root: string,
  threads: Array<{
    id: string;
    question: string;
    archived?: boolean;
    hidden?: boolean;
  }>,
) {
  const current = join(root, "sessions", "2026", "01", "02");
  const archive = join(root, "archived_sessions");
  mkdirSync(current, { recursive: true, mode: 0o700 });
  mkdirSync(archive, { mode: 0o700 });
  const db = new DatabaseSync(join(root, "state_5.sqlite"));
  try {
    db.exec(`CREATE TABLE threads (
      id TEXT PRIMARY KEY, rollout_path TEXT, cwd TEXT, title TEXT, source TEXT,
      thread_source TEXT, archived INTEGER, updated_at_ms INTEGER
    )`);
    const insert = db.prepare("INSERT INTO threads VALUES (?,?,?,?,?,?,?,?)");
    return new Map(
      threads.map(({ id, question, archived, hidden }) => {
        const path = join(
          archived ? archive : current,
          `rollout-2026-01-02T03-04-05-${id}.jsonl`,
        );
        writeFileSync(path, rollout(id, question, "Synthetic answer"));
        insert.run(
          id,
          path,
          moduleRoot,
          hidden ? hiddenWorkerText : "Synthetic title",
          "vscode",
          hidden ? "subagent" : "user",
          Number(Boolean(archived)),
          1000,
        );
        return [id, path];
      }),
    );
  } finally {
    db.close();
  }
}

type HistoryRow = { thread: string; digest: string; evidence: string };
const texts = (entry: { items: { text: string }[] }) =>
  entry.items.flatMap(({ text }) => (typeof text === "string" ? [text] : []));

test("history refresh publishes only complete profiles and keeps evaluation evidence revision-bound", (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "aos-history-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const store = join(root, "store");
  mkdirSync(store, { mode: 0o700 });
  const profile = join(root, "primary-profile");
  const other = join(root, "independent-profile");
  const original = "Synthetic original request";
  const edited = "Synthetic revised request";
  const paths = fixtureProfile(profile, [
    { id: active, question: original },
    { id: archived, question: "Synthetic archived request", archived: true },
    { id: worker, question: hiddenWorkerText, hidden: true },
  ]);
  fixtureProfile(other, [
    { id: independent, question: "Synthetic independent request" },
  ]);
  const activePath = paths.get(active);
  assert.ok(activePath);
  writeFileSync(
    join(dirname(activePath), `rollout-2026-01-02T03-04-05-${unindexed}.jsonl`),
    rollout(unindexed, unindexedText, "Synthetic answer"),
  );

  const transport = join(root, "transport");
  const reader =
    process.platform === "darwin"
      ? `/usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write-data (literal "/dev/null"))' python3 -I -B "$3" "$2"`
      : 'python3 -I -B "$3" "$2"';
  writeFileSync(
    transport,
    `#!/bin/sh
set -eu
case "$AOS_SYNTHETIC_HISTORY_FAILURE" in
  stalled) sleep 30 ;;
  missing-end) ${reader} | sed '$d' ;;
  failed-exit) ${reader}; exit 9 ;;
  *) exec ${reader} ;;
esac
`,
    { mode: 0o700 },
  );

  const cli = (
    args: string[],
    { input = "", failure = "", config = ["--store", store] } = {},
  ) =>
    spawnSync("bin/academic-os", ["repo-history", ...config, ...args], {
      encoding: "utf8",
      env: { ...process.env, AOS_SYNTHETIC_HISTORY_FAILURE: failure },
      input,
      timeout: 5000,
    });
  const result = (output: ReturnType<typeof cli>) => {
    assert.ifError(output.error);
    assert.equal(output.status, 0, output.stderr);
    for (const secret of [
      hiddenWorkerText,
      injectedText,
      toolOutput,
      unindexedText,
    ]) {
      assert.ok(
        !output.stdout.includes(secret),
        `Unexpected synthetic content: ${secret}`,
      );
    }
    return JSON.parse(output.stdout);
  };
  const run = (...args: string[]) => result(cli(args));
  const primaryRefresh = ["refresh", "primary", profile, "--via", transport];
  const list = (...args: string[]): HistoryRow[] =>
    run("list", "--profile", "primary", ...args).items;
  const show = (row: HistoryRow) =>
    run("show", "primary", row.thread, row.digest);

  const database = join(store, "conversations.sqlite");
  // An interrupted first initialization can leave only its exclusive file.
  writeFileSync(database, "", { mode: 0o600 });
  run("init");
  assert.equal(cli(["init"]).status, 2);
  assert.equal(run(...primaryRefresh).added, 3);
  run("refresh", "secondary", other, "--via", transport);
  const candidates = new Map(list().map((row) => [row.thread, row]));
  assert.deepEqual([...candidates.keys()].sort(), [active, archived]);
  const initial = candidates.get(active);
  const past = candidates.get(archived);
  assert.ok(initial && past);
  assert.deepEqual(list("--archived"), [past]);
  assert.deepEqual(texts(show(initial)), [original, "Synthetic answer"]);
  assert.deepEqual(texts(show(past)), [
    "Synthetic archived request",
    "Synthetic answer",
  ]);

  const excluded = list("--inventory").find(({ thread }) => thread === worker);
  assert.ok(excluded);
  assert.equal(excluded.evidence, "excluded");
  assert.deepEqual(show(excluded).items, []);

  const pin = [
    "pin",
    "primary",
    active,
    initial.digest,
    "moving-bounds",
    "1",
    "2",
    "--purpose",
    "evaluation",
  ];
  assert.equal(
    result(cli(pin, { input: "Preserve the demonstrated behavior." })).revision,
    initial.digest,
  );
  const trialRoot = join(root, "trial");
  mkdirSync(trialRoot, { mode: 0o700 });
  const staged = spawnSync(
    process.execPath,
    ["scripts/native-evaluation.mjs", "stage", "moving-bounds", trialRoot],
    { encoding: "utf8" },
  );
  assert.equal(staged.status, 0, staged.stderr);
  const { trial, fixtureSha256, requests } = JSON.parse(staged.stdout);
  const capture = JSON.stringify({
    trial,
    turns: requests.map((request: string) => ({
      request,
      reply: "Synthetic reply",
      elapsedMs: 11,
      firstSubstantiveMs: 5,
      toolTrace: [],
    })),
  });
  const reviewDir = join(trialRoot, "review");
  writeFileSync(join(reviewDir, "capture.json"), capture);
  const grade = ["grade", "release-a", trialRoot, fixtureSha256];
  assert.equal(cli(grade).status, 2);
  const { criteria } = JSON.parse(
    readFileSync(join(reviewDir, "fixture.json"), "utf8"),
  );
  writeFileSync(
    join(reviewDir, "judgment.json"),
    JSON.stringify({
      reviewer: "synthetic",
      fixtureSha256,
      captureSha256: createHash("sha256").update(capture).digest("hex"),
      criteria: Object.fromEntries(
        Object.keys(criteria).map((key) => [
          key,
          { verdict: "fail", evidence: "The reply contains no calculation." },
        ]),
      ),
    }),
  );
  assert.equal(run(...grade).outcome, "failed");
  assert.equal(run(...grade).outcome, "failed");
  const before = run("status");
  const beforeDatabase = readFileSync(database);
  writeFileSync(activePath, rollout(active, edited, "Synthetic answer"));

  for (const [failure, diagnostic] of [
    ["stalled", /History reader timed out/u],
    ["missing-end", /Invalid or incomplete history stream/u],
    ["failed-exit", /History reader did not finish cleanly/u],
  ] as const) {
    const rejected = cli(
      failure === "stalled"
        ? [...primaryRefresh, "--timeout-seconds", "1"]
        : primaryRefresh,
      { failure },
    );
    assert.ifError(rejected.error);
    assert.equal(rejected.status, 2, rejected.stderr);
    assert.equal(rejected.stdout, "");
    assert.match(rejected.stderr, diagnostic);
    assert.deepEqual(readFileSync(database), beforeDatabase);
  }

  const refreshed = run(...primaryRefresh);
  assert.equal(refreshed.updated, 1);
  assert.equal(refreshed.stats.unchanged, 2);
  const newer = list().find(({ thread }) => thread === active);
  assert.ok(newer && newer.digest !== initial.digest);
  assert.deepEqual(texts(show(newer)), [edited, "Synthetic answer"]);
  const historical = show(initial);
  assert.equal(historical.current, false);
  assert.deepEqual(texts(historical), [original, "Synthetic answer"]);
  const progress = run("progress", "--name", "moving-bounds");
  assert.equal(progress.trials.length, 1);
  const [historicalTrial] = progress.trials;
  assert.equal(historicalTrial.evidence, "historical");
  assert.deepEqual(historicalTrial.result.elapsedMsByTurn, [11]);
  assert.deepEqual(historicalTrial.result.firstSubstantiveMsByTurn, [5]);
  assert.equal(historicalTrial.result.sources[0].digest, initial.digest);
  assert.equal(progress.links.length, 1);
  assert.equal(progress.links[0].digest, initial.digest);
  assert.equal(progress.links[0].current, 0);
  assert.equal(
    cli(pin, { input: "Preserve the demonstrated behavior." }).status,
    2,
  );
  assert.deepEqual(run("status").profiles[1], before.profiles[1]);
  assert.equal(run(...primaryRefresh).stats.unchanged, 3);

  const attach = (answer: string, addition: string, turn = active) =>
    cli(["corroborate", "primary", active, newer.digest], {
      input: JSON.stringify({
        id: active,
        cwd: moduleRoot,
        turns: [
          {
            id: turn,
            messages: [
              ["userMessage", edited],
              ["final_answer", addition],
              ["final_answer", answer],
            ],
          },
        ],
      }),
    });
  const extra = "Synthetic clarification";
  assert.equal(attach("Contradiction", extra).status, 2);
  assert.equal(attach("Synthetic answer", extra, archived).status, 2);
  assert.deepEqual(texts(show(newer)), [edited, "Synthetic answer"]);
  const attached = result(attach("Synthetic answer", extra));
  assert.equal(attached.added, 1);
  assert.equal(result(attach("Synthetic answer", extra)).added, 0);
  assert.equal(attach("Synthetic answer", "Different clarification").status, 2);
  assert.equal(run(...primaryRefresh, "--full").unchanged, 3);
  const combined = list().find(({ thread }) => thread === active);
  assert.ok(combined && combined.digest === attached.revision);
  assert.deepEqual(texts(show(combined)), [edited, extra, "Synthetic answer"]);
  assert.equal(show(newer).current, false);
  writeFileSync(activePath, rollout(active, edited, "Replacement answer"));
  assert.equal(run(...primaryRefresh).updated, 1);
  assert.equal(show(combined).current, false);
  assert.deepEqual(texts(show(combined)), [edited, extra, "Synthetic answer"]);
  const mirrored = rollout(active, edited, "Replacement answer")
    .trimEnd()
    .split("\n");
  mirrored.splice(
    -1,
    0,
    JSON.stringify({
      type: "event_msg",
      timestamp: stamp,
      payload: { type: "agent_message", message: "Disagreeing mirror" },
    }),
  );
  writeFileSync(activePath, mirrored.concat("").join("\n"));
  run(...primaryRefresh);
  assert.ok(!list().some((row) => row.thread === active));
  const incompleteRow = list("--all").find((row) => row.thread === active);
  assert.ok(incompleteRow && incompleteRow.evidence === "partial");
  assert.ok(
    show(incompleteRow).header.meta.gaps.includes("unmatched-message-events"),
  );
  run("verify");

  const fleet = join(root, "fleet.json");
  const missing = join(root, "offline");
  const review = (...args: string[]) =>
    cli(["review", "--all", ...args], { config: ["--fleet", fleet] });
  const profileList = [{ profile: "primary", home: profile, via: transport }];
  writeFileSync(
    fleet,
    JSON.stringify({ version: 1, store, profiles: profileList }),
    { mode: 0o600 },
  );
  const unchanged = result(review("--changes"));
  assert.deepEqual(unchanged.items, []);
  assert.deepEqual(unchanged.notConfigured, ["secondary"]);
  const page = result(review("--limit", "1"));
  assert.deepEqual(
    [
      ...page.items,
      ...run("list", "--all", "--offset", String(page.nextOffset)).items,
    ]
      .map((row) => row.thread)
      .sort(),
    [active, archived, independent],
  );
  const inputOnly = threadId(6);
  writeFileSync(
    join(profile, "history.jsonl"),
    `${JSON.stringify({
      session_id: inputOnly,
      ts: 10,
      text: "Older synthetic cheat sheet request",
    })}\n{unfinished`,
  );
  const prompts = result(review("--changes", "--search", "CHEAT SHEET")).items;
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].thread, inputOnly);
  assert.equal(prompts[0].evidence, "prompts");
  assert.ok(
    show(prompts[0]).header.meta.gaps.includes("incomplete-cli-prompt-tail"),
  );
  assert.equal(prompts[0].scope, null);
  assert.equal(prompts[0].archived, null);
  assert.deepEqual(texts(show(prompts[0])), [
    "Older synthetic cheat sheet request",
  ]);
  assert.ok(!list().some((row) => row.thread === inputOnly));

  profileList.push({ profile: "offline", home: missing, via: transport });
  writeFileSync(
    fleet,
    JSON.stringify({ version: 1, store, profiles: profileList }),
  );
  const incomplete = review("--archived", "--search", "archived request");
  assert.equal(incomplete.status, 2);
  const partial = JSON.parse(incomplete.stdout);
  assert.deepEqual(partial.staleOrMissing, ["offline"]);
  assert.deepEqual(partial.missing, ["offline"]);
  assert.equal(partial.completed[0].profile, "primary");
  assert.deepEqual(
    partial.items.map((row: HistoryRow) => row.digest),
    [past.digest],
  );
});
