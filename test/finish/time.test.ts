import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultPlan,
  type Effort,
  parseEffort,
  summarizeEffort,
} from "../../src/finish/time.js";

const timezone = "Asia/Singapore";
const date = "2026-11-03";
const binding = { source: "timer", ref: "clock:1" };
const unknown = { kind: "unknown" };

function slot(
  start: string,
  end: string,
  startDate = date,
  endDate = startDate,
) {
  return {
    start: `${startDate}T${start}+08:00`,
    end: `${endDate}T${end}+08:00`,
    timezone,
  };
}

function measured(activityId: string, ...intervals: ReturnType<typeof slot>[]) {
  return parseEffort({
    activityId,
    actual: {
      kind: "measured",
      intervals: intervals.map((interval) => ({
        ...interval,
        evidence: binding,
      })),
    },
  });
}

test("missing 45-minute split changes the four-activity readback from 335 to 290", () => {
  const reading = slot("09:00", "11:30");
  const exercises = slot("13:00", "14:00");
  const split = slot("22:30", "23:15");
  const writing = slot("23:15", "00:00", date, "2026-11-04");
  const rehearsal = slot("00:00", "00:35", "2026-11-04");

  function withPlan(effort: Effort, ...intervals: ReturnType<typeof slot>[]) {
    return parseEffort({ ...effort, plan: { kind: "intervals", intervals } });
  }

  const entries = [
    withPlan(measured("A", reading), reading),
    withPlan(measured("B", exercises, split), exercises, split),
    withPlan(measured("C", writing), writing),
    withPlan(measured("D", rehearsal), rehearsal),
  ];
  const summary = summarizeEffort(entries);
  assert.deepEqual(
    [
      summary.plannedMinutes,
      summary.measuredMinutes,
      summary.intervals.length,
      summary.ambiguities.length,
    ],
    [335, 335, 10, 0],
  );
  assert.deepEqual(
    summary.intervals
      .filter(
        ({ activityId, kind }) => activityId === "B" && kind === "measured",
      )
      .map(({ start, end }) => [start, end]),
    [
      [exercises.start, exercises.end],
      [split.start, split.end],
    ],
  );

  const missing = summarizeEffort([
    ...entries.filter(({ activityId }) => activityId !== "B"),
    withPlan(measured("B", exercises), exercises),
  ]);
  assert.deepEqual(
    [missing.plannedMinutes, missing.measuredMinutes],
    [290, 290],
  );
});

test("changing booked minutes to measured requires actual timer or observation evidence", () => {
  const booked = slot("09:00", "10:00");
  const effort = parseEffort({
    activityId: "A",
    plan: { kind: "intervals", intervals: [booked] },
    actual: unknown,
  });
  const summary = summarizeEffort([effort]);
  assert.deepEqual(
    [summary.plannedMinutes, summary.measuredMinutes, summary.unknownCount],
    [60, 0, 1],
  );
  for (const source of [
    "booked",
    "due-date",
    "completion-timestamp",
    "codex-events",
  ]) {
    assert.throws(() =>
      parseEffort({
        activityId: "A",
        actual: {
          kind: "measured",
          intervals: [{ ...booked, evidence: { source, ref: "a" } }],
        },
      }),
    );
  }
});

test("a shared session is allocated once by using touching nonoverlapping subintervals", () => {
  const summary = summarizeEffort([
    measured("A", slot("09:00", "09:15")),
    measured("B", slot("09:15", "09:45")),
  ]);
  assert.equal(summary.measuredMinutes, 45);
  assert.deepEqual(summary.ambiguities, []);
});

test("overlap across tasks parks every competing claim while preserving separate splits", () => {
  const first = measured("A", slot("09:00", "10:00"), slot("11:00", "11:30"));
  const second = measured("B", {
    start: "2026-11-03T01:30:00Z",
    end: "2026-11-03T01:45:00Z",
    timezone: "UTC",
  });
  const summary = summarizeEffort([second, first]);
  assert.equal(summary.measuredMinutes, 30);
  assert.deepEqual(
    summary.ambiguities.map((ambiguity) => {
      assert.equal(ambiguity.reason, "interval-overlap");
      return [
        ambiguity.reason,
        ambiguity.claim.activityId,
        ambiguity.claim.start,
      ];
    }),
    [
      ["interval-overlap", "A", "2026-11-03T09:00+08:00"],
      ["interval-overlap", "B", "2026-11-03T01:30:00Z"],
    ],
  );
});

test("Codex estimates subtract explicit inactivity and keep anchor provenance", () => {
  const estimated = parseEffort({
    activityId: "A",
    actual: {
      kind: "estimated",
      basis: {
        source: "codex-events",
        anchors: [
          { ...slot("09:00", "10:00"), startRef: "event:1", endRef: "event:2" },
        ],
        inactive: [slot("09:15", "09:30"), slot("09:20", "09:35")],
      },
    },
  });
  const summary = summarizeEffort([estimated]);
  assert.equal(summary.measuredMinutes, 0);
  assert.equal(summary.estimatedMinutes, 40);
  assert.deepEqual(
    summary.intervals.map((interval) => [
      interval.start,
      interval.end,
      interval.kind,
    ]),
    [
      ["2026-11-03T01:00:00.000Z", "2026-11-03T01:15:00.000Z", "estimated"],
      ["2026-11-03T01:35:00.000Z", "2026-11-03T10:00+08:00", "estimated"],
    ],
  );
  const contested = summarizeEffort([
    estimated,
    measured("B", slot("09:45", "10:10")),
  ]);
  assert.equal(contested.estimatedMinutes, 15);
  assert.equal(contested.measuredMinutes, 0);
  assert.equal(contested.ambiguities.length, 2);
});

test("duration evidence keeps its grade and parks potentially overlapping undated placement", () => {
  const live = measured("A", slot("23:55", "00:10", date, "2026-11-04"));
  const reported = {
    kind: "reported",
    date: "2026-11-04",
    timezone,
    minutes: 25,
    ownerTurn: "turn:1",
  };
  const estimate = parseEffort({
    activityId: "C",
    actual: {
      kind: "estimated",
      date: "2026-11-05",
      timezone,
      minutes: 60,
      basis: { source: "comparison", ref: "lesson:1" },
    },
  });
  const contested = parseEffort({ activityId: "B", actual: reported });
  const summary = summarizeEffort([live, contested, estimate]);
  assert.deepEqual(
    [
      summary.measuredMinutes,
      summary.reportedMinutes,
      summary.estimatedMinutes,
    ],
    [15, 0, 60],
  );
  assert.deepEqual(summary.ambiguities, [
    { reason: "unplaced-overlap", claim: { ...reported, activityId: "B" } },
  ]);
  const reconciled = parseEffort({
    activityId: "B",
    actual: { ...reported, overlap: "disjoint" },
  });
  assert.equal(
    summarizeEffort([live, reconciled, estimate]).reportedMinutes,
    25,
  );
});

test("effort rejects malformed civil dates, invalid timezones, nonsensical intervals and open keys", () => {
  const actual = {
    kind: "reported",
    date,
    timezone,
    minutes: 15,
    ownerTurn: "turn:1",
  };
  for (const value of [
    { ...actual, date: "2026-02-29" },
    { ...actual, timezone: "Mars/Office" },
    { ...actual, milliseconds: 200 },
    { ...actual, minutes: -1 },
    { ...actual, ownerTurn: " " },
  ]) {
    assert.throws(() => parseEffort({ activityId: "A", actual: value }));
  }
  for (const value of [
    slot("10:00", "09:00"),
    { ...slot("09:00", "10:00"), start: "2026-02-29T09:00+08:00" },
    { ...slot("09:00", "10:00"), start: "2026-11-03T09:00:00.0001+08:00" },
    { ...slot("09:00", "10:00"), start: "2026-11-03T09:00" },
  ]) {
    assert.throws(() => measured("A", value));
  }
});

test("planning prefers an override, then the robust median, then workload and defaults", () => {
  const history = [
    {
      kind: "tutorial",
      date: "2026-10-02",
      minutes: 40,
      workload: 3,
      evidence: "reported",
    },
    {
      kind: "tutorial",
      date: "2026-10-01",
      minutes: 50,
      workload: 3,
      evidence: "measured",
    },
    {
      kind: "tutorial",
      date: "2026-10-03",
      minutes: 700,
      workload: 3,
      evidence: "reported",
    },
    { kind: "tutorial", date: "2026-10-04", minutes: 4, evidence: "estimated" },
    {
      kind: "assignment",
      date: "2026-10-04",
      minutes: 200,
      evidence: "measured",
    },
    {
      kind: "tutorial",
      date: "2025-11-02",
      minutes: 500,
      evidence: "measured",
    },
    {
      kind: "tutorial",
      date: "2026-11-04",
      minutes: 500,
      evidence: "measured",
    },
  ] as const;
  const input = { kind: "tutorial", date } as const;
  assert.deepEqual(
    defaultPlan({
      ...input,
      ownerMinutes: 30,
      workload: 3,
      history: [...history],
    }),
    { kind: "minutes", date, minutes: 30, basis: "override" },
  );
  assert.deepEqual(
    defaultPlan({ ...input, workload: 3, history: [...history] }),
    { kind: "minutes", date, minutes: 50, basis: "history" },
  );
  assert.deepEqual(
    defaultPlan({ ...input, workload: 3, history: history.slice(3) }),
    { kind: "minutes", date, minutes: 36, basis: "workload" },
  );
  assert.deepEqual(defaultPlan({ ...input, kind: "research-writing" }), {
    kind: "minutes",
    date,
    minutes: 90,
    basis: "default",
  });
  assert.throws(() => defaultPlan({ ...input, date: "2026-11-31" }));
});

test("planned overlaps and fall-back clock changes use absolute instants in separate lanes", () => {
  const repeatedHour = {
    start: "2026-11-01T01:30-04:00",
    end: "2026-11-01T01:30-05:00",
    timezone: "America/New_York",
  };
  const first = parseEffort({
    activityId: "A",
    plan: { kind: "intervals", intervals: [repeatedHour] },
    actual: {
      kind: "measured",
      intervals: [{ ...repeatedHour, evidence: binding }],
    },
  });
  const second = parseEffort({
    activityId: "B",
    plan: { kind: "intervals", intervals: [repeatedHour] },
    actual: unknown,
  });
  const summary = summarizeEffort([first, second]);
  assert.deepEqual(
    [summary.plannedMinutes, summary.measuredMinutes, summary.unknownCount],
    [0, 60, 1],
  );
  assert.deepEqual(
    summary.ambiguities.map(({ reason }) => reason),
    ["interval-overlap", "interval-overlap"],
  );
});

test("explicit plans supply missing history without overriding enough recent actuals", () => {
  const kind = "final-review";
  const input = { kind, date, workload: 3 } as const;
  const knownPlan = {
    kind,
    date: "2024-10-01",
    minutes: 44,
    workload: 3,
    evidence: "planned",
  } as const;
  const reported = {
    kind,
    date: "2026-10-01",
    minutes: 0.1,
    workload: 3,
    evidence: "reported",
  } as const;
  assert.deepEqual(defaultPlan({ kind, date }), {
    kind: "minutes",
    date,
    minutes: 30,
    basis: "default",
  });
  assert.deepEqual(defaultPlan({ ...input, history: [knownPlan, reported] }), {
    kind: "minutes",
    date,
    minutes: 44,
    basis: "history",
  });
  assert.deepEqual(
    defaultPlan({
      ...input,
      history: [
        knownPlan,
        reported,
        { ...reported, date: "2026-10-02", evidence: "measured" },
        { ...reported, date: "2026-10-03", minutes: 0.2 },
      ],
    }),
    { kind: "minutes", date, minutes: 1, basis: "history" },
  );
  assert.deepEqual(defaultPlan({ ...input, ownerMinutes: 0.1 }), {
    kind: "minutes",
    date,
    minutes: 1,
    basis: "override",
  });
  assert.throws(() => defaultPlan({ ...input, ownerMinutes: 0 }));
  assert.throws(() => defaultPlan({ ...input, workload: 1e9 }));
});

test("retrospective split claims retain their grade and park overlap with measured intervals", () => {
  const estimated = parseEffort({
    activityId: "a",
    actual: {
      kind: "estimated",
      basis: {
        source: "retrospective",
        ref: "artifact-export:1",
        intervals: [
          slot("22:30", "23:00"),
          slot("00:15", "01:00", "2026-11-04"),
        ],
      },
    },
  });
  assert.equal(summarizeEffort([estimated]).estimatedMinutes, 75);
  const contested = summarizeEffort([
    estimated,
    measured("b", slot("22:45", "23:00")),
  ]);
  assert.equal(contested.estimatedMinutes, 45);
  assert.equal(contested.measuredMinutes, 0);
  assert.equal(contested.ambiguities.length, 2);
  assert.ok(
    contested.intervals.some(
      (claim) => "ref" in claim && claim.ref === "artifact-export:1",
    ),
  );
});

test("zero plans and absurd clock claims are rejected at the time boundary", () => {
  for (const value of [
    {
      plan: { kind: "minutes", date, minutes: 0, basis: "override" },
      actual: unknown,
    },
    {
      plan: { kind: "minutes", date, minutes: 1e9, basis: "override" },
      actual: unknown,
    },
    {
      actual: {
        kind: "reported",
        date,
        timezone,
        minutes: 1501,
        ownerTurn: "owner:1",
      },
    },
    {
      actual: {
        kind: "estimated",
        basis: {
          source: "retrospective",
          ref: " ",
          intervals: [slot("09:00", "10:00")],
        },
      },
    },
  ])
    assert.throws(() => parseEffort({ activityId: "a", ...value }));
  for (const value of [
    slot("09:00", "10:00", date, "2026-11-06"),
    { ...slot("09:00", "10:00"), start: "2026-11-03T09:00+16:00" },
  ])
    assert.throws(() => measured("a", value));
});

test("known comparable workload scales prior planning durations", () => {
  const input = { kind: "lecture", date, workload: 4 } as const;
  const plan = {
    kind: "lecture",
    date: "2026-10-01",
    minutes: 85,
    evidence: "planned",
  } as const;
  assert.deepEqual(defaultPlan({ ...input, history: [plan] }), {
    kind: "minutes",
    date,
    minutes: 180,
    basis: "workload",
  });
  assert.deepEqual(
    defaultPlan({
      ...input,
      history: [
        { ...plan, workload: 2 },
        { ...plan, workload: 10 },
      ],
    }),
    {
      kind: "minutes",
      date,
      minutes: 170,
      basis: "history",
    },
  );
});
