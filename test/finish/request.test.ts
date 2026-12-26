import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  type FinishIntent,
  finishRequestSchema,
  intentDigest,
  parseFinishRequest,
  type SessionRecord,
} from "../../src/finish/request.js";

const sha256 = "a".repeat(64);
const date = "2026-12-26";
const request = {
  action: "commit",
  target: { semester: "2026 Semester 1", module: "AA1234" },
  definitionSha256: sha256,
  sessionId: "thread:1/turn:1",
  activityId: "tutorial-2a",
  date,
  kind: "tutorial",
  title: "Tutorial 1 question 2(a)",
  evidenceRef: "thread:1/turn:4",
} as const;

const practice = {
  scope: { area: "20 Tutorials", units: ["01 Sets"] },
  status: "partial",
  covered: "Learner started exercise 2(a) independently.",
  next: "Grade the original after the learner submits it.",
  sources: [],
  artifacts: [],
  outstanding: ["The remainder of exercise 2(a)"],
} satisfies SessionRecord;

const completion = {
  ...practice,
  status: "complete",
  covered: "Checked exercise 2(a) against the stated conditions.",
  next: "Start exercise 2(b).",
  outstanding: [],
} satisfies SessionRecord;

test("planning and historic tracking have short, distinct request shapes", () => {
  const plan = {
    ...request,
    action: "plan",
    workload: 2,
    task: {
      name: "create",
      listId: "list-1",
      sourceOccurrenceId: "tutorial-1:2a",
      title: request.title,
      doDate: date,
    },
  };
  assert.deepEqual(parseFinishRequest(plan), plan);
  const historic = {
    ...request,
    actual: { kind: "unknown" },
    task: { name: "track", listId: "list-1", taskId: "task-1" },
  };
  assert.deepEqual(parseFinishRequest(historic), historic);
  const inspect = { action: "inspect", target: request.target };
  assert.deepEqual(parseFinishRequest(inspect), inspect);
  const resume = {
    ...inspect,
    action: "resume",
    sessionId: request.sessionId,
    activityId: request.activityId,
  };
  assert.deepEqual(parseFinishRequest(resume), resume);
  assert.doesNotThrow(() =>
    z.toJSONSchema(finishRequestSchema, { io: "input" }),
  );
});

test("independent practice can close as partial with no solution or exact clock", () => {
  const input = { ...request, record: practice };
  assert.deepEqual(parseFinishRequest(input), input);
  const effect = { name: "complete", listId: "list-1", taskId: "task-1" };
  assert.throws(
    () => parseFinishRequest({ ...input, task: effect }),
    /completion requires a complete record/iu,
  );
  const complete = { ...request, record: completion, task: effect };
  assert.deepEqual(parseFinishRequest(complete), complete);
});

test("reject unsupported actions, scopes, provenance and authority fields", () => {
  const task = { name: "complete", listId: "list-1", taskId: "task-1" };
  const create = {
    name: "create",
    listId: "list-1",
    sourceOccurrenceId: "exercise-2a",
    title: "Exercise 2(a)",
    doDate: date,
  };
  const bad: unknown[] = [
    request,
    { ...request, actual: { kind: "unknown" } },
    { ...request, task: { ...task, name: "track" } },
    { ...request, action: "plan", task },
    { ...request, action: "plan", record: completion },
    { ...request, action: "plan", actual: { kind: "unknown" } },
    {
      ...request,
      action: "plan",
      task: { ...create, provenance: { claim: "assertion" } },
    },
    { ...request, action: "plan", task: { ...create, root: "authority" } },
    { ...request, action: "plan", task: { ...create, doDate: "2026-02-29" } },
    { ...request, action: "plan", task: { ...create, sourceOccurrenceId: "" } },
    {
      ...request,
      record: { ...completion, outstanding: ["Remaining exercise"] },
    },
    { ...request, record: { ...completion, covered: " " } },
    { ...request, record: { ...completion, body: "raw Markdown" } },
    {
      ...request,
      record: {
        ...completion,
        scope: { ...completion.scope, units: ["01 Sets", "01 Sets"] },
      },
    },
    {
      ...request,
      target: { ...request.target, researchProject: "project" },
      record: completion,
    },
    { ...request, target: { researchProject: "project" }, record: completion },
    {
      ...request,
      target: { ...request.target, module: "../AA1234" },
      record: completion,
    },
    { ...request, definitionSha256: "x".repeat(64), record: completion },
    { ...request, supersedes: "a".repeat(63), record: completion },
    { ...request, date: "0000-01-01", record: completion },
    { ...request, date: "2026-11-31", record: completion },
  ];
  for (const value of bad) assert.throws(() => parseFinishRequest(value));
});

test("portable paths and a checked TeX/PDF pair protect complete artifact claims", () => {
  const tex = { path: "20 Tutorials/2a.tex", role: "solutions", sha256 };
  const pdf = {
    path: "20 Tutorials/2a.pdf",
    role: "solutions",
    sha256,
    inspected: true,
  };
  const withArtifacts = (...artifacts: unknown[]) => ({
    ...request,
    record: { ...completion, artifacts },
  });
  assert.doesNotThrow(() => parseFinishRequest(withArtifacts(tex, pdf)));
  assert.throws(
    () => parseFinishRequest(withArtifacts(tex)),
    /matching TeX and inspected PDF/iu,
  );
  assert.throws(() =>
    parseFinishRequest(withArtifacts(tex, { ...pdf, inspected: false })),
  );
  assert.throws(() => parseFinishRequest(withArtifacts(tex, pdf, pdf)));
  assert.doesNotThrow(() =>
    parseFinishRequest({
      ...request,
      record: { ...practice, artifacts: [tex] },
    }),
  );
  assert.doesNotThrow(() =>
    parseFinishRequest(
      withArtifacts({ ...pdf, role: "attempt", inspected: undefined }),
    ),
  );
  for (const file of [
    "/etc/passwd",
    "A/../B",
    "A/./B",
    "A//B",
    "A/.hidden/..",
    "C:/B",
    "A\\B",
    "A/CON.pdf",
    "A/B.",
  ]) {
    assert.throws(
      () =>
        parseFinishRequest({
          ...request,
          record: {
            ...completion,
            sources: [{ file, locator: "p. 2", sha256 }],
          },
        }),
      /path relative/iu,
    );
  }
});

test("research accepts local owner-assigned practice and checks the meeting and exact unit shape", () => {
  const record = {
    ...practice,
    scope: {
      area: "20 Exercises",
      meeting: "2024-02-29 Toy examples",
      thread: "examples",
      unit: "01 Test exercises",
      basis: "owner-question",
    },
  };
  const input = {
    ...request,
    target: { researchProject: "Toy Example" },
    kind: "research-exercises",
    record,
  };
  assert.deepEqual(parseFinishRequest(input), input);
  for (const scope of [
    { ...record.scope, meeting: "2026-02-29 Toy examples" },
    { ...record.scope, meeting: "2024-02-29  Toy examples" },
    { ...record.scope, unit: "20 Exercises/01 Test exercises" },
    { ...record.scope, basis: "source" },
  ]) {
    assert.throws(() =>
      parseFinishRequest({ ...input, record: { ...record, scope } }),
    );
  }
});

test("the digest ignores object ordering and preserves the content and order of arrays", () => {
  const input = { ...request, record: practice } satisfies FinishIntent;
  const reordered = {
    record: {
      ...practice,
      scope: { units: ["01 Sets"], area: "20 Tutorials" as const },
    },
    ...request,
  };
  assert.match(intentDigest(input), /^[0-9a-f]{64}$/u);
  assert.equal(intentDigest(input), intentDigest(reordered));
  assert.notEqual(
    intentDigest(input),
    intentDigest({ ...input, activityId: "tutorial-2b" }),
  );
  const a = { ...input, record: { ...practice, outstanding: ["a", "b"] } };
  const b = { ...input, record: { ...practice, outstanding: ["b", "a"] } };
  assert.notEqual(intentDigest(a), intentDigest(b));
});

test("native intervals accept one midnight with an earlier wall clock end", () => {
  const start = "2026-12-31T23:45+08:00";
  const interval = {
    start,
    end: "2027-01-01T00:00+08:00",
    timezone: "Asia/Singapore",
  };
  const clock = {
    action: "clock",
    stage: "prepare",
    target: request.target,
    sessionId: request.sessionId,
    activityId: request.activityId,
    digest: sha256,
    slot: 0,
    taskId: "task",
    source: "computer-use",
    observedAt: "2027-01-01T01:00:00Z",
    before: null,
    nonrecurring: true,
  };
  assert.doesNotThrow(() => parseFinishRequest({ ...clock, interval }));
  for (const end of [
    "2026-12-31T00:00+08:00",
    "2027-01-01T23:45+08:00",
    "2027-01-01T23:55+08:00",
    "2027-01-02T00:00+08:00",
    "2027-01-01T00:00+09:00",
  ]) {
    assert.throws(() =>
      parseFinishRequest({ ...clock, interval: { ...interval, end } }),
    );
  }
  assert.throws(() =>
    parseFinishRequest({
      ...clock,
      interval: {
        start: "2026-10-31T23:45-04:00",
        end: "2026-11-01T01:30-05:00",
        timezone: "America/New_York",
      },
    }),
  );
});
