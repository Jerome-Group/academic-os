import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  clockRequirement,
  maximumClockSlots,
} from "../../src/finish/clock-interval.js";
import { parseEffort, summarizeEffort } from "../../src/finish/time.js";

const helper = join(process.cwd(), "skills/finish/scripts/effort.mjs");
const timezone = "Asia/Singapore";
const origin = Date.parse("2026-11-03T23:40:00+08:00") / 1_000;
const at = (minutes: number) => origin + minutes * 60;
const iso = (minutes: number) => new Date(at(minutes) * 1_000).toISOString();
const window = (start: number, end: number) => ({
  start: at(start),
  end: at(end),
});
const turn = (
  id: string,
  activityId: string | undefined,
  start: number,
  end: number | null,
  status = "completed",
) => ({
  id,
  activityId,
  startedAt: at(start),
  completedAt: end === null ? null : at(end),
  status,
});

function call(value: unknown, script = helper, cwd = process.cwd()) {
  return spawnSync(process.execPath, [script], {
    cwd,
    input: JSON.stringify(value),
    encoding: "utf8",
  });
}

function read(value: unknown, script = helper, cwd = process.cwd()) {
  const run = call(value, script, cwd);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, "");
  const output = JSON.parse(run.stdout) as {
    schemaVersion: number;
    sessionId: string | null;
    activities: unknown[];
    parked: Array<{ reason: string }>;
  };
  assert.equal(output.schemaVersion, 1);
  const effects = output.activities.map(parseEffort);
  return { ...output, activities: effects, summary: summarizeEffort(effects) };
}

const host = { threadId: "synthetic-thread", timezone };

test("adjacent owner turns split activities, exclude engine time, and cross midnight within the limit", () => {
  const turns = [
    turn("a1", "reading", 0, 3),
    turn("a2", "reading", 12, 15),
    turn("b1", "practice", 16, 18),
    turn("b2", "practice", 23, 24),
    turn("bot", undefined, 28, 30),
    turn("b3", "practice", 31, 32),
    turn("b4", "practice", 42, 44),
    turn("b5", "practice", 120, 125),
    turn("b6", "practice", 130, 133),
    turn("p", "pending", 135, null, "inProgress"),
  ];
  const base = { ...host, interruptions: [window(7, 8), window(6, 7)] };
  const output = read({ ...base, turns });
  assert.deepEqual(
    read({ ...base, turns: [...turns, turns[0], turns[3]].reverse() }),
    output,
  );
  assert.equal(output.summary.measuredMinutes, 0);
  assert.equal(output.summary.estimatedMinutes, 27);
  assert.equal(output.summary.unknownCount, 1);
  assert.deepEqual(
    output.summary.intervals.map(({ activityId, start, end }) => [
      activityId,
      start,
      end,
    ]),
    [
      ["reading", iso(3), iso(6)],
      ["reading", iso(8), iso(12)],
      ["practice", iso(18), iso(23)],
      ["practice", iso(32), iso(42)],
      ["practice", iso(125), iso(130)],
    ],
  );
  assert.deepEqual(
    output.parked.map(({ reason }) => reason),
    [
      "activity-change",
      "unattributed-turn",
      "unattributed-turn",
      "gap-limit",
      "unresolved-turn",
    ],
  );
  assert.match(output.sessionId ?? "", /^codex-session:[a-f\d]{64}$/u);
  assert.equal(JSON.stringify(output).includes(host.threadId), false);

  const tighter = read({ ...base, turns, gapSeconds: 300 });
  assert.equal(tighter.sessionId, output.sessionId);
  assert.equal(tighter.summary.estimatedMinutes, 10);
  const appended = read({
    ...base,
    turns: [...turns, turn("after", "reading", 138, 139)],
  });
  assert.equal(appended.sessionId, output.sessionId);
  const anotherThread = read({ ...base, turns, threadId: "other-thread" });
  assert.notEqual(anotherThread.sessionId, output.sessionId);
  const firstAnchorRef = (result: typeof output) => {
    const { actual } =
      result.activities.find(({ activityId }) => activityId === "reading") ??
      {};
    assert.ok(
      actual?.kind === "estimated" && actual.basis.source === "codex-events",
    );
    return actual.basis.anchors[0]?.startRef;
  };
  assert.notEqual(firstAnchorRef(anotherThread), firstAnchorRef(output));
});

test("pinned session start survives newly retrieved history and missing anchors park", () => {
  const before = turn("older", "previous-session", -10, -8);
  const turns = [
    turn("first", "reading", 0, 3),
    turn("second", "reading", 12, 15),
  ];
  const output = read({ ...host, turns });
  const retry = read({
    ...host,
    turns: [before, ...turns],
    sessionStartTurnId: "first",
  });
  assert.equal(retry.sessionId, output.sessionId);
  assert.deepEqual(retry, output);
  const missing = read({ ...host, turns, sessionStartTurnId: "missing" });
  assert.deepEqual(missing.parked, [{ reason: "missing-boundary" }]);
  assert.equal(missing.summary.unknownCount, 1);
});

test("contradictory turns, simultaneous clocks and unplaced events cannot become time", () => {
  const turns = [
    turn("first", "reading", 0, 1),
    turn("conflict", "reading", 4, 5),
    turn("conflict", "other", 4, 6),
    turn("b", "reading", 8, 9),
    turn("twins-1", "reading", 10, 11),
    turn("twins-2", "other", 10, 11),
    turn("c", "reading", 13, 14),
    turn("d", "reading", 15, 16),
  ];
  const output = read({ ...host, turns, sessionStartTurnId: "first" });
  assert.deepEqual(
    read({ ...host, turns: [...turns].reverse(), sessionStartTurnId: "first" }),
    output,
  );
  assert.equal(output.summary.estimatedMinutes, 1);
  assert.equal(output.summary.unknownCount, 1);
  assert.ok(
    output.parked.some(({ reason }) => reason === "simultaneous-turns"),
  );
  const unplaced = read({
    ...host,
    turns: [...turns, { id: "pending", status: "inProgress" }],
  });
  assert.deepEqual(unplaced.parked, [{ reason: "unplaced-turn" }]);
  assert.equal(unplaced.summary.estimatedMinutes, 0);

  const covered = read({
    ...host,
    turns: [
      turn("agent-only", undefined, 0, 20),
      turn("a1", "reading", 3, 4),
      turn("a2", "reading", 10, 11),
      turn("a3", "reading", 23, 26),
      turn("a4", "reading", 31, 34),
    ],
  });
  assert.equal(covered.summary.estimatedMinutes, 5);
  assert.deepEqual(
    covered.parked.map(({ reason }) => reason),
    ["engine-overlap", "engine-overlap"],
  );
});

test("manual split allocations reserve evidence before inferred work and contested slices stay parked", () => {
  const output = read({
    ...host,
    turns: [turn("a", "reading", 0, 1), turn("b", "reading", 16, 17)],
    manual: [
      {
        activityId: "practice",
        kind: "measured",
        intervals: [
          { ...window(3, 5), source: "timer", ref: "timer:1" },
          { ...window(7, 9), source: "timer", ref: "timer:2" },
          { ...window(12, 14), source: "observed", ref: "observation:1" },
        ],
      },
      {
        activityId: "reflection",
        kind: "retrospective",
        ref: "artifact-clock:1",
        intervals: [window(5, 7), window(8, 10)],
      },
      {
        activityId: "paused",
        kind: "reported",
        date: "2026-11-03",
        minutes: 0,
        ref: "owner-turn:1",
      },
    ],
    activityIds: ["unknown"],
  });
  assert.equal(output.summary.measuredMinutes, 4);
  assert.equal(output.summary.estimatedMinutes, 8);
  assert.equal(output.summary.reportedMinutes, 0);
  assert.equal(output.summary.unplaced.length, 1);
  assert.equal(output.summary.unknownCount, 1);
  assert.deepEqual(output.summary.ambiguities, []);
  assert.deepEqual(
    output.parked.map(({ reason }) => reason),
    ["overlapping-allocation", "overlapping-allocation"],
  );
  assert.equal(
    output.activities.find(({ activityId }) => activityId === "unknown")?.actual
      .kind,
    "unknown",
  );
  assert.equal(
    output.activities.find(({ activityId }) => activityId === "paused")?.actual
      .kind,
    "reported",
  );
});

test("fully interrupted and output-limit estimates remain unknown", () => {
  const blocked = read({
    ...host,
    turns: [turn("a", "reading", 0, 1), turn("b", "reading", 2, 3)],
    interruptions: [window(1, 2)],
  });
  assert.equal(blocked.summary.unknownCount, 1);
  assert.equal(blocked.parked[0]?.reason, "inactive-gap");
  const many = read({
    ...host,
    turns: Array.from({ length: 130 }, (_, i) =>
      turn(`a${i}`, "reading", 2 * i, 2 * i + 1),
    ),
  });
  assert.equal(many.summary.unknownCount, 1);
  assert.deepEqual(many.parked, [
    { reason: "evidence-limit", activityId: "reading" },
  ]);
});

const guided = (id: string, activity: string, start: number, end: number) => ({
  ...turn(id, activity, start, end),
  guided: true,
});

test("guided study uses owner starts through a transition and an in-progress closeout, preserving real breaks", () => {
  const turns = [
    guided("a1", "reading", 0, 3),
    guided("a2", "reading", 5, 7),
    { ...guided("b1", "practice", 10, 12), closes: "reading" },
    guided("b2", "practice", 16, 19),
    {
      ...turn("finish", undefined, 22, null, "inProgress"),
      closes: "practice",
    },
    guided("past-end", "other-session", 25, 29),
  ];
  const projection = {
    ...host,
    turns,
    sessionStartTurnId: "a1",
    sessionEndTurnId: "finish",
    interruptions: [window(13, 15)],
  };
  const output = read(projection);
  assert.deepEqual(
    read({ ...projection, turns: [...turns, turns[1]].reverse() }),
    output,
  );
  assert.equal(output.summary.estimatedMinutes, 20);
  assert.equal(output.summary.measuredMinutes, 0);
  assert.deepEqual(
    output.summary.intervals.map(({ activityId, start, end }) => [
      activityId,
      start,
      end,
    ]),
    [
      ["reading", iso(0), iso(5)],
      ["reading", iso(5), iso(10)],
      ["practice", iso(10), iso(13)],
      ["practice", iso(15), iso(16)],
      ["practice", iso(16), iso(22)],
    ],
  );
  assert.deepEqual(output.parked, []);
  assert.equal(output.activities.length, 2);
  const actual = output.activities.find(
    ({ activityId }) => activityId === "reading",
  )?.actual;
  assert.ok(
    actual?.kind === "estimated" && actual.basis.source === "codex-events",
  );
  assert.equal(
    actual.basis.anchors[0]?.endRef,
    actual.basis.anchors[1]?.startRef,
  );

  const conflict = read({
    ...projection,
    turns: [...turns, { ...turns[4], startedAt: at(23) }],
  });
  assert.equal(conflict.summary.estimatedMinutes, 0);
  assert.deepEqual(conflict.parked, [{ reason: "conflicting-end" }]);
});

test("isolated requests, side work, engine overlap, and unattended gaps cannot imply guided study", () => {
  const close = {
    ...turn("finish", undefined, 5, null, "inProgress"),
    closes: "reading",
  };
  const lone = read({ ...host, turns: [guided("a", "reading", 0, 1), close] });
  assert.equal(lone.summary.unknownCount, 1);
  for (const unrelated of [
    turn("side", "mail", 2, 3),
    turn("failed", undefined, 2, 3, "failed"),
    turn("pending", undefined, 2, null, "inProgress"),
    turn("unattributed", undefined, 2, 3),
  ]) {
    const cut = read({
      ...host,
      turns: [
        guided("a", "reading", 0, 1),
        unrelated,
        guided("b", "reading", 4, 5),
        { ...close, startedAt: at(8) },
      ],
    });
    assert.equal(cut.summary.estimatedMinutes, 0);
  }
  const overlap = read({
    ...host,
    turns: [guided("a", "reading", 0, 6), guided("b", "reading", 4, 5)],
  });
  assert.equal(overlap.summary.estimatedMinutes, 0);
  assert.equal(overlap.parked[0]?.reason, "engine-overlap");

  const idle = read({
    ...host,
    gapSeconds: 3_600,
    turns: [
      guided("a", "reading", 0, 2),
      guided("b", "reading", 7, 8),
      guided("c", "reading", 47, 49),
      { ...close, startedAt: at(50) },
    ],
  });
  assert.deepEqual(
    idle.summary.intervals.map(({ start, end }) => [start, end]),
    [[iso(0), iso(7)]],
  );
  assert.ok(idle.parked.some(({ reason }) => reason === "gap-limit"));
});

test("explicit delivery measures the artifact handoff to the second while retrospective evidence takes precedence", () => {
  const draft = {
    ...turn("draft", "written", 1, 64),
    completedAt: at(64) + 26,
  };
  const followup = turn("followup", undefined, 70, 74);
  const selection = {
    activityId: "written",
    startTurnId: "draft",
    endTurnId: "draft",
  };
  const projection = {
    ...host,
    turns: [draft, followup],
    deliveries: [selection],
  };
  const output = read(projection);
  assert.deepEqual(
    read({
      ...projection,
      turns: [followup, draft, draft],
      deliveries: [selection, selection],
    }),
    output,
  );
  assert.equal(output.summary.estimatedMinutes, 0);
  assert.equal(output.summary.measuredMinutes * 60, 3_806);
  const actual = output.activities[0]?.actual;
  assert.ok(actual?.kind === "measured");
  assert.equal(actual.intervals[0]?.start, iso(1));
  assert.equal(Date.parse(actual.intervals[0]?.end ?? "") / 1_000, at(64) + 26);
  assert.match(
    actual.intervals[0]?.evidence.ref ?? "",
    /^codex-delivery:[a-f\d]{64}$/u,
  );
  assert.equal(read({ ...projection, deliveries: [] }).summary.unknownCount, 1);
  const owner = read({
    ...projection,
    manual: [
      {
        activityId: "written",
        kind: "retrospective",
        ref: "owner-closeout",
        intervals: [window(1, 39)],
      },
    ],
  });
  assert.equal(owner.summary.estimatedMinutes, 38);
  assert.equal(owner.summary.measuredMinutes, 0);
});

test("delivery requires completed contiguous selection and parks contested claims", () => {
  const turns = [turn("a", "written", 0, 40), turn("b", "written", 42, 50)];
  const selection = { activityId: "written", startTurnId: "a", endTurnId: "b" };
  const projection = { ...host, turns, deliveries: [selection] };
  assert.equal(read(projection).summary.measuredMinutes, 50);
  const interrupted = read({ ...projection, interruptions: [window(40, 41)] });
  assert.equal(interrupted.summary.unknownCount, 1);
  assert.ok(
    interrupted.parked.some(({ reason }) => reason === "contested-delivery"),
  );
  const contested = read({
    ...projection,
    deliveries: [selection, { ...selection, endTurnId: "a" }],
  });
  assert.equal(contested.summary.measuredMinutes, 0);
  assert.equal(
    contested.parked.filter(({ reason }) => reason === "contested-delivery")
      .length,
    2,
  );
  const ownerWins = read({
    ...projection,
    manual: [
      {
        activityId: "study",
        kind: "measured",
        intervals: [{ ...window(41, 43), source: "timer", ref: "timer:1" }],
      },
    ],
  });
  assert.equal(ownerWins.summary.measuredMinutes, 2);
  assert.equal(ownerWins.summary.unknownCount, 1);
  for (const invalid of [
    [turns[0], turn("external", undefined, 39, 41), turns[1]],
    [turns[0], turn("b", "written", 60, 70)],
    [turns[0], turn("b", "written", 42, null, "inProgress")],
    [turns[0], turns[1], turn("next-activity", "other", 48, 52)],
    [...turns, { ...turns[1], completedAt: at(51) }],
  ]) {
    const output = read({ ...projection, turns: invalid, gapSeconds: 3_600 });
    assert.equal(output.summary.measuredMinutes, 0);
    assert.ok(
      output.parked.some(({ reason }) => reason === "invalid-delivery"),
    );
  }
  assert.equal(
    read({ ...projection, sessionEndTurnId: "a" }).summary.measuredMinutes,
    0,
  );
});

test("copied runtime needs only Node and ignores everything outside its stdin projection", () => {
  const root = mkdtempSync(join(tmpdir(), "finish-effort-"));
  try {
    const installed = join(root, "effort.mjs");
    copyFileSync(helper, installed);
    const projection = {
      ...host,
      turns: [
        guided("a", "reading", 1, 2),
        guided("b", "reading", 8, 9),
        { ...turn("draft", "written", 12, 42), closes: "reading" },
      ],
      deliveries: [
        { activityId: "written", startTurnId: "draft", endTurnId: "draft" },
      ],
    };
    const closure = read(projection, installed, root);
    assert.deepEqual(closure, read(projection));
    assert.equal(closure.summary.estimatedMinutes, 11);
    assert.equal(closure.summary.measuredMinutes, 30);
    const malformedAttribution = call(
      {
        ...projection,
        turns: [
          {
            ...turn("pending", undefined, 1, null, "inProgress"),
            guided: true,
          },
        ],
      },
      installed,
      root,
    );
    assert.equal(malformedAttribution.status, 1);
    assert.equal(malformedAttribution.stdout, "");
    assert.equal(
      malformedAttribution.stderr,
      '{"error":"INVALID_PROJECTION"}\n',
    );
    assert.deepEqual(
      read({ ...host, turns: [] }, installed, root).activities,
      [],
    );
    const rejected = call(
      {
        ...projection,
        turns: [
          { ...projection.turns[0], items: [{ text: "synthetic-secret" }] },
        ],
      },
      installed,
      root,
    );
    assert.equal(rejected.status, 1);
    assert.equal(rejected.stdout, "");
    assert.equal(rejected.stderr, '{"error":"INVALID_PROJECTION"}\n');

    const tooLarge = call(
      { ...projection, text: "x".repeat(256 * 1024) },
      installed,
      root,
    );
    assert.equal(tooLarge.status, 1);
    assert.equal(tooLarge.stdout, "");
    assert.equal(tooLarge.stderr, '{"error":"PROJECTION_TOO_LARGE"}\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stale in-progress observations do not erase bounded terminal effort", () => {
  const turns = [
    turn("a", "reading", 0, 1),
    turn("b", "reading", 3, 4),
    turn("c", "reading", 6, 7),
    turn("d", "reading", 9, 10),
  ];
  const output = read({ ...host, turns });
  assert.equal(output.summary.estimatedMinutes, 6);
  const stale = turn("b", "reading", 3, null, "inProgress");
  for (const observations of [[...turns, stale], [stale, ...turns].reverse()]) {
    assert.deepEqual(read({ ...host, turns: observations }), output);
  }

  const contradictory = read({
    ...host,
    turns: [...turns, stale, turn("b", "reading", 3, 5)],
  });
  assert.equal(contradictory.summary.estimatedMinutes, 2);
  assert.equal(contradictory.summary.intervals[0]?.start, iso(7));
  assert(
    contradictory.parked.some(({ reason }) => reason === "simultaneous-turns"),
  );
  const differentAttribution = read({
    ...host,
    turns: [...turns, { ...stale, activityId: "other" }],
  });
  assert.equal(differentAttribution.summary.estimatedMinutes, 2);
  assert.equal(differentAttribution.summary.unknownCount, 1);
});

test("split actuals beyond the native slot budget retain all evidenced effort", () => {
  const turns = Array.from({ length: 66 }, (_, index) =>
    turn(`turn-${index}`, "reading", index * 5, index * 5 + 1),
  );
  const interruptions = Array.from({ length: 64 }, (_, index) =>
    window(index * 5 + 2, index * 5 + 3),
  );
  const overBudget = read({ ...host, turns, interruptions });
  const [effort] = overBudget.activities;
  assert(effort);
  assert.equal(overBudget.summary.intervals.length, maximumClockSlots + 1);
  assert.equal(overBudget.summary.estimatedMinutes, 196);
  const plan = { kind: "historical-unknown" } as const;
  assert.deepEqual(clockRequirement(effort, false, plan), {
    grade: "estimated",
    slots: [],
    limitation: "unsupported-native-interval",
  });
  // Trim an entire uncredited tail so the same split pattern has exactly 128 spells.
  const supportedSpells = read({
    ...host,
    turns: turns.slice(0, -1),
    interruptions,
  });
  const [supported] = supportedSpells.activities;
  assert(supported);
  assert.equal(
    clockRequirement(supported, false, plan).slots.length,
    maximumClockSlots,
  );
});
