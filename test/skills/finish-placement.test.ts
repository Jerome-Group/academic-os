import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";

const wall = (clock: string, date = "2027-01-09") => `${date}T${clock}+08:00`;
const span = (start: string, end: string) => ({
  start: wall(start),
  end: wall(end),
});
const timezone = "Asia/Singapore";
const native = (start: string, end: string) => ({
  ...span(start, end),
  timezone,
});
const plan = (...intervals: ReturnType<typeof native>[]) => ({
  kind: "intervals",
  intervals,
});

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "finish-placement-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const installed = join(root, "finish");
  await cp("skills/finish", installed, { recursive: true });
  const run = (input: unknown, status = 0) => {
    const result = spawnSync(
      process.execPath,
      [join(installed, "scripts", "place.mjs")],
      {
        cwd: root,
        input: JSON.stringify(input),
        encoding: "utf8",
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.stderr, "");
    assert.equal(result.status, status, result.stdout);
    return JSON.parse(result.stdout);
  };
  const view = (busy: ReturnType<typeof span>[] = []) => ({
    complete: true,
    observedAt: wall("08:56"),
    coverage: { start: wall("08:00"), end: wall("23:00", "2027-01-10") },
    busy,
  });
  return { run, view };
}

test("places a dependency chain around duplicate calendars, native Tasks and current reservations", async (t) => {
  const { run, view } = await fixture(t);
  const ninety = [span("09:00", "10:30")];
  const result = run({
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view([
        span("10:00", "10:05"),
        span("09:00", "09:08"),
        span("09:00", "09:08"),
      ]),
      nativeTasks: view([span("09:02", "09:09"), span("09:40", "09:50")]),
      reservations: view([span("09:09", "09:10")]),
    },
    work: [
      { id: "proof", minutes: 20, windows: ninety },
      {
        id: "exercise",
        minutes: 10,
        exact: native("09:50", "10:00"),
        windows: ninety,
      },
      { id: "review", minutes: 25, windows: ninety },
    ],
  });
  assert.deepEqual(result, {
    status: "proposed",
    placements: [
      { id: "proof", plan: plan(native("09:10", "09:30")) },
      { id: "exercise", plan: plan(native("09:50", "10:00")) },
      { id: "review", plan: plan(native("10:05", "10:30")) },
    ],
  });
});

test("keeps split gaps and all approved minutes, including a native overnight interval", async (t) => {
  const { run, view } = await fixture(t);
  const overnight = { start: wall("23:30"), end: wall("00:30", "2027-01-10") };
  const result = run({
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view([span("22:50", "23:30")]),
      nativeTasks: view(),
      reservations: view(),
    },
    work: [
      {
        id: "rehearsal",
        minutes: 90,
        minimumMinutes: 20,
        windows: [overnight, span("22:00", "22:50")],
      },
    ],
  });
  assert.deepEqual(result.placements, [
    {
      id: "rehearsal",
      plan: plan(native("22:00", "22:50"), {
        start: overnight.start,
        end: wall("00:10", "2027-01-10"),
        timezone,
      }),
    },
  ]);
});

test("places all approved split work in adjacent windows beyond one editable slot", async (t) => {
  const { run, view } = await fixture(t);
  const first = { start: wall("09:00"), end: wall("03:00", "2027-01-10") };
  const second = {
    start: first.end,
    end: wall("15:00", "2027-01-10"),
  };
  const input = {
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view(),
      nativeTasks: view(),
      reservations: view(),
    },
    work: [
      {
        id: "approved-work",
        minutes: 1_500,
        minimumMinutes: 60,
        windows: [second, first],
      },
    ],
  };
  assert.deepEqual(run(input), {
    status: "proposed",
    placements: [
      {
        id: "approved-work",
        plan: plan(
          { ...first, timezone },
          { ...second, end: wall("10:00", "2027-01-10"), timezone },
        ),
      },
    ],
  });

  const exact = {
    start: wall("02:00", "2027-01-10"),
    end: wall("04:00", "2027-01-10"),
    timezone,
  };
  assert.deepEqual(
    run({
      ...input,
      work: [
        {
          id: "fixed-work",
          minutes: 120,
          exact,
          windows: [second, first],
        },
      ],
    }).placements,
    [{ id: "fixed-work", plan: plan(exact) }],
  );
});

test("rejects incomplete availability, impossible clocks and durations that would need shortening", async (t) => {
  const { run, view } = await fixture(t);
  const windows = [span("09:00", "09:40")];
  const input = {
    timezone,
    now: wall("09:00:05"),
    availability: {
      calendar: view(),
      nativeTasks: view([span("09:30", "09:40")]),
      reservations: view(),
    },
    work: [
      { id: "proof", minutes: 30, windows },
      { id: "exercise", minutes: 5, windows },
    ],
  };
  assert.deepEqual(run(input), {
    status: "unplaced",
    placements: [
      {
        id: "proof",
        reason: "insufficient-time",
        minutes: 30,
        availableMinutes: 29,
        shortfallMinutes: 1,
      },
      { id: "exercise", reason: "prerequisite-unplaced", blockedBy: "proof" },
    ],
  });
  const { nativeTasks, ...partial } = input.availability;
  assert.deepEqual(
    run({
      ...input,
      availability: {
        ...partial,
        calendar: { ...partial.calendar, complete: false },
        reservations: { ...partial.reservations, observedAt: wall("08:55") },
      },
    }),
    {
      status: "unplaced",
      reason: "availability-unverified",
      sources: ["calendar", "nativeTasks", "reservations"],
    },
  );
  assert.equal(
    run({ ...input, work: [{ id: "proof", minutes: 10.5, windows }] }, 2)
      .reason,
    "invalid-input",
  );
  assert.equal(
    run(
      {
        ...input,
        work: [
          {
            id: "proof",
            minutes: 30,
            windows: [{ start: "2027-02-30T09:00+08:00", end: wall("10:00") }],
          },
        ],
      },
      2,
    ).reason,
    "invalid-input",
  );
  assert.equal(
    run({
      ...input,
      work: [
        { id: "proof", minutes: 15, windows, exact: native("09:20", "09:35") },
      ],
      availability: {
        ...partial,
        calendar: { ...partial.calendar, observedAt: input.now },
        reservations: { ...partial.reservations, observedAt: input.now },
        nativeTasks: { ...nativeTasks, observedAt: input.now },
      },
    }).placements[0].reason,
    "exact-unavailable",
  );
});

test("keeps the split minimum on every block when no early block can take the extra minutes", async (t) => {
  const { run, view } = await fixture(t);
  const result = run({
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view(),
      nativeTasks: view(),
      reservations: view(),
    },
    work: [
      {
        id: "review",
        minutes: 90,
        minimumMinutes: 30,
        windows: [
          span("09:00", "09:40"),
          span("10:00", "10:40"),
          span("11:00", "11:40"),
        ],
      },
    ],
  });
  assert.deepEqual(result.placements, [
    {
      id: "review",
      plan: plan(
        native("09:00", "09:30"),
        native("10:00", "10:30"),
        native("11:00", "11:30"),
      ),
    },
  ]);
});

test("rejects an impossible wall clock and starts outside the repeated fall-back hour", async (t) => {
  const { run } = await fixture(t);
  const timezone = "America/New_York";
  const now = "2027-11-07T01:35-05:00";
  const window = { start: now, end: "2027-11-07T03:00-05:00" };
  const view = { complete: true, observedAt: now, coverage: window, busy: [] };
  const input = {
    timezone,
    now,
    availability: { calendar: view, nativeTasks: view, reservations: view },
    work: [{ id: "review", minutes: 30, windows: [window] }],
  };
  assert.deepEqual(run(input).placements, [
    {
      id: "review",
      plan: {
        kind: "intervals",
        intervals: [
          {
            start: "2027-11-07T02:00-05:00",
            end: "2027-11-07T02:30-05:00",
            timezone,
          },
        ],
      },
    },
  ]);
  assert.equal(
    run(
      {
        ...input,
        work: [
          {
            id: "review",
            minutes: 30,
            windows: [{ start: "2027-11-07T02:00-04:00", end: window.end }],
          },
        ],
      },
      2,
    ).reason,
    "invalid-input",
  );
});

test("an earlier approved split keeps its dependent work feasible", async (t) => {
  const { run, view } = await fixture(t);
  const input = {
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view(),
      nativeTasks: view(),
      reservations: view(),
    },
    work: [
      {
        id: "proof",
        minutes: 60,
        minimumMinutes: 30,
        windows: [
          span("09:00", "09:30"),
          span("10:00", "10:30"),
          span("12:00", "13:00"),
        ],
      },
      { id: "exercise", minutes: 30, windows: [span("10:30", "11:00")] },
    ],
  };
  assert.deepEqual(run(input), {
    status: "proposed",
    placements: [
      {
        id: "proof",
        plan: plan(native("09:00", "09:30"), native("10:00", "10:30")),
      },
      { id: "exercise", plan: plan(native("10:30", "11:00")) },
    ],
  });
  const [proof, exercise] = input.work;
  assert(proof && exercise);
  const { minimumMinutes: _minimum, ...contiguous } = proof;
  assert.equal(
    run({ ...input, work: [contiguous, exercise] }).placements[1].reason,
    "insufficient-time",
  );
});

test("an approved split uses the editable suffix after a repeated hour", async (t) => {
  const { run } = await fixture(t);
  const timezone = "America/New_York";
  const now = "2027-11-07T01:35-05:00";
  const early = {
    start: "2027-11-07T01:45-05:00",
    end: "2027-11-07T02:30-05:00",
  };
  const late = {
    start: "2027-11-07T04:00-05:00",
    end: "2027-11-07T04:30-05:00",
  };
  const windows = [early, late];
  const view = {
    complete: true,
    observedAt: now,
    coverage: { start: now, end: late.end },
    busy: [],
  };
  const input = {
    timezone,
    now,
    availability: { calendar: view, nativeTasks: view, reservations: view },
    work: [{ id: "review", minutes: 60, minimumMinutes: 30, windows }],
  };
  assert.deepEqual(run(input).placements, [
    {
      id: "review",
      plan: plan(
        { start: "2027-11-07T02:00-05:00", end: early.end, timezone },
        { ...late, timezone },
      ),
    },
  ]);
  assert.equal(
    run({
      ...input,
      availability: {
        ...input.availability,
        calendar: {
          ...view,
          busy: [{ start: "2027-11-07T02:29-05:00", end: early.end }],
        },
      },
    }).placements[0].reason,
    "no-editable-placement",
  );
});

test("move availability stays scoped to the exact Task and keeps coincident events busy", async (t) => {
  const { run, view } = await fixture(t);
  const task = {
    id: "existing-task",
    minutes: 60,
    windows: [span("09:00", "12:00")],
    exact: native("10:30", "11:30"),
  };
  const input = {
    timezone,
    now: wall("08:57"),
    availability: {
      calendar: view(),
      nativeTasks: view(),
      reservations: { ...view(), replacingTaskId: task.id },
    },
    work: [task],
  };
  assert.deepEqual(run(input).placements[0].plan, plan(task.exact));
  assert.equal(
    run({
      ...input,
      availability: {
        ...input.availability,
        calendar: view([span("10:00", "11:00")]),
      },
    }).placements[0].reason,
    "exact-unavailable",
  );
  assert.equal(
    run({ ...input, work: [task, { ...task, id: "other" }] }, 2).message,
    "Replacement availability belongs to one exact Task",
  );
});
