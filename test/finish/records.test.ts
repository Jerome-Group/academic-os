import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { parse } from "yaml";
import { sha256 } from "../../src/checksum.js";
import {
  recordIdentity,
  resolveRecordReplacement,
} from "../../src/contract/numbered-record-identity.js";
import { publishRecord } from "../../src/finish/records.js";
import {
  type FinishIntent,
  intentDigest,
  parseFinishRequest,
  type SessionRecord,
} from "../../src/finish/request.js";
import { readFinalPapers } from "../../src/learning-materials/final-papers.js";
import { readFinalReviewRecords } from "../../src/learning-materials/final-review-records.js";

type Intent = FinishIntent & { record: SessionRecord };
const lectureArea = "70 Learning/10 Lectures";
const lectureRecords = `${lectureArea}/records`;
const lectureSource = "10 Learning Materials/10 Lecture Materials/Sets.md";
const attempt = `${lectureArea}/01 Sets/Exercise_Attempt.md`;
const meeting = "2026-12-22 Example";
const learning = `20 Supervisor Meetings/${meeting}/10 Learning`;
const researchMap = "00 Project Admin/40 Research Map.json";
const researchSource = `20 Supervisor Meetings/${meeting}/Sources/Background.md`;

const sourceBytes = "Issued mathematical material.\n";
const attemptBytes = "The learner’s original answer.\n";
const authority = "{}\n";
const mapSeed = {
  threads: [
    {
      key: "sets",
      order: 1,
      title: "Sets",
      question: "closure",
      status: "open",
      progress: "Preserve existing progress.",
      sources: ["background"],
      meeting_work: [],
      promoted: { concepts: [], research_notes: [] },
    },
  ],
};

async function home(t: TestContext, name: string) {
  const base = await realpath(await mkdtemp(join(tmpdir(), "aos-records-")));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, name);
  const stateRoot = join(base, "state");
  await mkdir(root);
  await mkdir(stateRoot, { mode: 0o700 });
  const write = async (path: string, contents: string) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), contents);
  };
  return { base, root, stateRoot, write };
}

function admitted(value: unknown): Intent {
  const parsed = parseFinishRequest(value);
  assert(parsed.action === "commit" && parsed.record);
  return { ...parsed, record: parsed.record };
}

async function moduleFixture(t: TestContext) {
  const fixture = await home(t, "AA1234");
  await fixture.write("00 Module Admin/10 Module Definition.json", authority);
  const unit = (lectures: string[]) => ({
    topics: ["Sets"],
    lectures,
    textbook: [],
    tutorials: [],
  });
  await fixture.write(
    "00 Module Admin/40 Source Map.json",
    JSON.stringify({
      units: [
        { unit: "01 Sets", source: unit([lectureSource]) },
        { unit: "02 Maps", source: unit(["02 Maps.md"]) },
      ],
    }),
  );
  await fixture.write(lectureSource, sourceBytes);
  await fixture.write("02 Maps.md", sourceBytes);
  await fixture.write(attempt, attemptBytes);
  await mkdir(join(fixture.root, lectureRecords));
  const intent = admitted({
    action: "commit",
    target: { semester: "2026 Semester 1", module: "AA1234" },
    definitionSha256: sha256(authority),
    sessionId: "private-session",
    activityId: "sets-lecture",
    date: "2026-12-26",
    kind: "lecture",
    title: "01 Sets, definition 2",
    evidenceRef: "private-evidence",
    record: {
      scope: { area: "10 Lectures", units: ["01 Sets"] },
      status: "partial",
      covered: "Worked through definition 2 together.",
      next: "Continue with example 3.",
      sources: [
        {
          file: lectureSource,
          locator: "definition 2",
          sha256: sha256(sourceBytes),
        },
      ],
      artifacts: [
        { path: attempt, sha256: sha256(attemptBytes), role: "attempt" },
      ],
      outstanding: ["Example 3"],
    },
  });
  return { ...fixture, intent };
}

async function researchFixture(t: TestContext) {
  const fixture = await home(t, "Example Research");
  await fixture.write("00 Project Admin/10 Project Definition.json", authority);
  await fixture.write(researchMap, `${JSON.stringify(mapSeed, null, 2)}\n`);
  await fixture.write(
    "00 Project Admin/20 Source Register.json",
    JSON.stringify({
      sources: [
        {
          id: "background",
          title: "Background",
          authority: "primary",
          role: "core",
          storage: "meeting",
          locator: "https://example.org/background",
          local_file: researchSource,
          status: "reading",
          evidence: "Assigned background.",
        },
      ],
    }),
  );
  await fixture.write(
    `20 Supervisor Meetings/${meeting}/Meeting.md`,
    "# Meeting\n",
  );
  await fixture.write(researchSource, sourceBytes);
  await mkdir(join(fixture.root, learning, "01 Closure"), { recursive: true });
  await mkdir(join(fixture.root, learning, "records"));
  const intent = admitted({
    action: "commit",
    target: { researchProject: "Example Research" },
    definitionSha256: sha256(authority),
    sessionId: "private-session",
    activityId: "closure",
    date: "2026-12-26",
    kind: "research-learning",
    title: "Closure, example 3",
    evidenceRef: "private-evidence",
    record: {
      scope: {
        area: "10 Learning",
        meeting,
        unit: "01 Closure",
        thread: "sets",
        basis: "source",
      },
      status: "complete",
      covered: "Read and checked example 3.",
      next: "Compare with the next example.",
      sources: [
        {
          file: researchSource,
          locator: "example 3",
          sha256: sha256(sourceBytes),
        },
      ],
      artifacts: [],
      outstanding: [],
    },
  });
  return { ...fixture, intent };
}

test("numbers ordinary Module records, replays exact bytes and appends corrections", async (t) => {
  const fixture = await moduleFixture(t);
  const original = `${lectureRecords}/7-earlier.md`;
  await fixture.write(original, "Preserve the existing owner record.\n");
  await fixture.write(
    `${lectureRecords}/0007-earlier (1).md`,
    "Preserve the existing owner record.\n",
  );
  await fixture.write(
    `${lectureRecords}/007-unrelated.md`,
    "Another older record.\n",
  );
  const first = await publishRecord(fixture);
  assert.equal(first.path, `${lectureRecords}/0008-01-sets-definition-2.md`);
  const firstBytes = await readFile(join(fixture.root, first.path), "utf8");
  assert.equal(first.sha256, sha256(firstBytes));
  const [header] = firstBytes.slice(4).split("\n---\n");
  assert.equal(parse(header ?? "").unit, "01 Sets");
  assert.doesNotMatch(firstBytes, /private-session|private-evidence/u);
  assert.match(firstBytes, /kind: session/u);
  assert.deepEqual(await publishRecord({ ...fixture, existing: first }), first);
  const duplicate = `${lectureRecords}/8-owner-copy.md`;
  await fixture.write(duplicate, firstBytes);
  await assert.rejects(
    publishRecord({ ...fixture, existing: first }),
    /record number is already in use/u,
  );
  await unlink(join(fixture.root, duplicate));
  const correction = admitted({
    ...fixture.intent,
    supersedes: intentDigest(fixture.intent),
    record: {
      ...fixture.intent.record,
      covered: "The example accompanied definition 2.",
      unaided: "Reproduced the definition with every quantifier.",
    },
  });
  const sibling = `${lectureRecords}/08-distinct.md`;
  const siblingBytes =
    "---\ndate: 2026-12-25\ntarget: 02 Maps\n---\nAnother owner record.\n";
  await fixture.write(sibling, siblingBytes);
  const intersecting = `${lectureRecords}/8-intersecting.md`;
  await fixture.write(
    intersecting,
    "---\ndate: 2026-12-25\ntarget: 01 Sets, definition 2\n---\nOwner follow-up.\n",
  );
  await assert.rejects(
    publishRecord({ ...fixture, intent: correction, previous: first }),
    /exact Finish receipt/u,
  );
  assert(
    !(await readdir(join(fixture.root, lectureRecords))).some((name) =>
      name.startsWith("0009-"),
    ),
  );
  await unlink(join(fixture.root, intersecting));
  const second = await publishRecord({
    ...fixture,
    intent: correction,
    previous: first,
  });
  assert.equal(second.path, `${lectureRecords}/0009-01-sets-definition-2.md`);
  assert.equal(
    await readFile(join(fixture.root, sibling), "utf8"),
    siblingBytes,
  );
  const secondBytes = await readFile(join(fixture.root, second.path), "utf8");
  assert.match(secondBytes, /kind: understanding/u);
  assert.match(secondBytes, /supersedes: "0008"/u);
  assert.deepEqual(
    await publishRecord({ ...fixture, intent: correction, previous: first }),
    second,
  );
  assert.equal(
    await readFile(join(fixture.root, original), "utf8"),
    "Preserve the existing owner record.\n",
  );
  assert.equal(
    await readFile(join(fixture.root, first.path), "utf8"),
    firstBytes,
  );
  assert.equal(
    await readFile(join(fixture.root, attempt), "utf8"),
    attemptBytes,
  );
  await fixture.write(second.path, "Owner's edit.\n");
  await assert.rejects(
    publishRecord({ ...fixture, intent: correction, previous: first }),
    /differs from the published bytes/u,
  );
  assert.equal(
    await readFile(join(fixture.root, second.path), "utf8"),
    "Owner's edit.\n",
  );
  await unlink(join(fixture.root, second.path));
  await assert.rejects(
    publishRecord({ ...fixture, intent: correction, previous: first }),
    /differs from the published bytes/u,
  );
  await assert.rejects(readFile(join(fixture.root, second.path)), /ENOENT/u);
});

test("rejects wrong units, source ownership, false coverage and changed evidence before publishing", async (t) => {
  const fixture = await moduleFixture(t);
  const { intent } = fixture;
  const run = (record: SessionRecord) =>
    publishRecord({ ...fixture, intent: admitted({ ...intent, record }) });
  await assert.rejects(
    run({
      ...intent.record,
      scope: { area: "10 Lectures", units: ["Unknown unit"] },
    }),
    /unit absent/u,
  );
  await assert.rejects(
    run({
      ...intent.record,
      sources: [
        { file: "02 Maps.md", locator: "example", sha256: sha256(sourceBytes) },
      ],
    }),
    /outside the selected Module Source Map/u,
  );
  await assert.rejects(
    run({ ...intent.record, status: "complete", outstanding: [], sources: [] }),
    /mapped lecture source/u,
  );
  const outsideAttempt = `${lectureArea}/02 Maps/Exercise_Attempt.md`;
  await fixture.write(outsideAttempt, attemptBytes);
  await assert.rejects(
    run({
      ...intent.record,
      artifacts: [
        { path: outsideAttempt, role: "attempt", sha256: sha256(attemptBytes) },
      ],
    }),
    /outside its selected work home/u,
  );
  await fixture.write(attempt, "Edited since proof.\n");
  await assert.rejects(publishRecord(fixture), /evidence changed/u);
  await unlink(join(fixture.root, attempt));
  await symlink(join(fixture.root, lectureSource), join(fixture.root, attempt));
  await assert.rejects(publishRecord(fixture), /symbolic link/u);
  await fixture.write(
    "00 Module Admin/10 Module Definition.json",
    '{"revision":2}\n',
  );
  await assert.rejects(publishRecord(fixture), /authority changed/u);
  assert.deepEqual(await readdir(join(fixture.root, lectureRecords)), []);
});

test("requires an ordinary records home and real PDF bytes", async (t) => {
  const fixture = await moduleFixture(t);
  const body = "This is not a PDF.\n";
  const pair = `${lectureArea}/01 Sets/Notes`;
  await fixture.write(`${pair}.tex`, "TeX fixture\n");
  await fixture.write(`${pair}.pdf`, body);
  const intent = admitted({
    ...fixture.intent,
    record: {
      ...fixture.intent.record,
      artifacts: [
        { path: `${pair}.tex`, role: "notes", sha256: sha256("TeX fixture\n") },
        {
          path: `${pair}.pdf`,
          role: "notes",
          sha256: sha256(body),
          inspected: true,
        },
      ],
    },
  });
  await assert.rejects(publishRecord({ ...fixture, intent }), /no PDF header/u);
  await rm(join(fixture.root, lectureRecords), { recursive: true });
  await symlink(fixture.stateRoot, join(fixture.root, lectureRecords));
  await assert.rejects(publishRecord(fixture), /ordinary directory/u);
  assert.deepEqual(await readdir(fixture.stateRoot), []);
});

test("publishes a complete Final Review through the existing past-paper reader", async (t) => {
  const fixture = await moduleFixture(t);
  const area = "70 Learning/40 Past Papers";
  const paper = "AA1234_Final_2024-2025";
  const questions = `30 Assessments/40 Finals/${paper}_Questions.pdf`;
  const pdf = "%PDF-1.4\nSynthetic fixture\n";
  await fixture.write(questions, pdf);
  await mkdir(join(fixture.root, area, "records"), { recursive: true });
  const artifacts: SessionRecord["artifacts"] = [];
  for (const role of ["solutions", "concepts"] as const) {
    const stem = `${area}/${paper}/Final Review ${role}`;
    await fixture.write(`${stem}.tex`, "TeX fixture\n");
    await fixture.write(`${stem}.pdf`, pdf);
    artifacts.push(
      { path: `${stem}.tex`, sha256: sha256("TeX fixture\n"), role },
      { path: `${stem}.pdf`, sha256: sha256(pdf), role, inspected: true },
    );
  }
  const intent = admitted({
    ...fixture.intent,
    activityId: "review",
    kind: "final-review",
    title: "AA1234 2024/2025 Final Review",
    task: {
      name: "complete",
      listId: "example-list",
      taskId: "example-review",
    },
    record: {
      ...fixture.intent.record,
      scope: { area: "40 Past Papers", units: [], target: questions },
      status: "complete",
      unaided: "Reproduced the first argument.",
      studyEvidence: "reviewed",
      sources: [
        { file: questions, locator: "Questions 1–3", sha256: sha256(pdf) },
      ],
      artifacts,
      outstanding: [],
    },
  });
  const noConcepts = admitted({
    ...intent,
    record: {
      ...intent.record,
      artifacts: artifacts.filter(({ role }) => role !== "concepts"),
    },
  });
  await assert.rejects(
    publishRecord({ ...fixture, intent: noConcepts }),
    /Solutions and Concepts/u,
  );
  const other = "AA1234_Final_2023-2024";
  await fixture.write(`30 Assessments/40 Finals/${other}_Questions.pdf`, pdf);
  const crossPaper = await Promise.all(
    artifacts.map(async (artifact) => {
      const path = artifact.path.replace(paper, other);
      await fixture.write(
        path,
        await readFile(join(fixture.root, artifact.path), "utf8"),
      );
      return { ...artifact, path };
    }),
  );
  await assert.rejects(
    publishRecord({
      ...fixture,
      intent: admitted({
        ...intent,
        record: { ...intent.record, artifacts: crossPaper },
      }),
    }),
    /outside its selected work home/u,
  );
  const papers = await readFinalPapers(fixture.root, "AA1234");
  assert.deepEqual(
    await readFinalReviewRecords(fixture.root, questions, papers),
    [],
  );
  const result = await publishRecord({ ...fixture, intent });
  const otherQuestions = `30 Assessments/40 Finals/${other}_Questions.pdf`;
  await assert.rejects(
    publishRecord({
      ...fixture,
      previous: result,
      intent: admitted({
        ...intent,
        supersedes: intentDigest(intent),
        record: {
          ...intent.record,
          scope: { area: "40 Past Papers", units: [], target: otherQuestions },
          sources: [
            {
              file: otherQuestions,
              locator: "Question 1",
              sha256: sha256(pdf),
            },
          ],
          artifacts: crossPaper,
        },
      }),
    }),
    /exact Finish receipt/u,
  );
  assert.deepEqual(
    await readFinalReviewRecords(fixture.root, otherQuestions, papers),
    [],
  );
  assert.deepEqual(
    await readFinalReviewRecords(fixture.root, questions, papers),
    [{ path: result.path }],
  );
  const body = await readFile(join(fixture.root, result.path), "utf8");
  assert.match(body, /target: AA1234 24\/25 Final/u);
  assert.match(body, /kind: session/u);
  assert.match(body, /Reproduced the first argument/u);
});

test("Final Review retains unrelated same-number Task and source evidence", async (t) => {
  const fixture = await moduleFixture(t);
  const code = "AA1234";
  const home = "70 Learning/40 Past Papers/records";
  const path = (name: string) => `${home}/${name}.md`;
  const paper = (name: string) =>
    `30 Assessments/40 Finals/${code}_Final_${name === "Alpha" ? "2025-2026" : "2024-2025"}_Questions.pdf`;
  const review = (
    name: string,
    task: string,
    supersedes = "",
    primary = true,
  ) =>
    `---\ndate: 2026-12-26\ntarget: ${code} ${name === "Alpha" ? "25/26" : "24/25"} Final\nmode: final-review\nkind: session\nstatus: complete\nstudy_evidence: reviewed\nsources:\n  - file: ${paper(name === "Alpha" ? "Beta" : "Alpha")}\n${primary ? `  - file: ${paper(name)}\n` : ""}${task ? `task_id: ${task}\n` : ""}${supersedes}---\n`;
  for (const name of ["Alpha", "Beta"])
    await fixture.write(paper(name), sourceBytes);
  const papers = await readFinalPapers(fixture.root, code);
  const read = (name: string) =>
    readFinalReviewRecords(fixture.root, paper(name), papers);
  await fixture.write(path("0012-alpha"), review("Alpha", "old-alpha-task"));
  await fixture.write(
    path("0012-alpha (1)"),
    review("Alpha", "old-alpha-task"),
  );
  await fixture.write(path("012-beta"), review("Beta", "beta-task"));
  await fixture.write(
    path("0010-context-only"),
    review("Alpha", "unrelated-task", "", false),
  );
  assert.deepEqual(await read("Alpha"), [
    { path: path("0012-alpha"), taskId: "old-alpha-task" },
  ]);

  const replacement = path("0013-alpha-correction");
  await fixture.write(replacement, review("Alpha", "", 'supersedes: "12"\n'));
  assert.deepEqual(await read("Alpha"), [{ path: replacement }]);
  const beta = [{ path: path("012-beta"), taskId: "beta-task" }];
  assert.deepEqual(await read("Beta"), beta);

  await fixture.write(path("0012-alpha-other"), review("Alpha", "other-task"));
  await assert.rejects(read("Alpha"), /numeric replacement/u);
  assert.deepEqual(await read("Beta"), beta);
});

test("record identity binds authorized bare years and separates explicit mode and units", async (t) => {
  const fixture = await moduleFixture(t);
  const code = "AA1234";
  const alias = "BB4321";
  const questions = `30 Assessments/40 Finals/${code}_${alias}_Final_2024_Questions.pdf`;
  const contextual = `30 Assessments/40 Finals/${code}_Final_2025-2026_Questions.pdf`;
  const target = `AY24-25 ${alias} Final`;
  await fixture.write(questions, sourceBytes);
  await fixture.write(contextual, sourceBytes);
  await fixture.write(
    "00 Module Admin/40 Source Map.json",
    JSON.stringify({
      units: [],
      finals: [{ questions, academic_year: "2024-2025" }],
    }),
  );
  const papers = await readFinalPapers(fixture.root, code);
  const input = {
    target,
    sources: [{ file: contextual }, { file: questions }],
  };
  assert.equal(recordIdentity(input, true).questions, undefined);
  assert.equal(recordIdentity(input, true, papers).questions, questions);
  assert.equal(
    recordIdentity({ ...input, sources: [{ file: contextual }] }, true, papers)
      .questions,
    undefined,
  );
  const identity = (fields: object) =>
    recordIdentity({ target: "Exercise B", ...fields }, false);
  const candidate = (path: string, fields: object) => ({
    path,
    number: "12",
    identity: identity(fields),
  });
  const selected = candidate("selected", {
    units: ["Unit B", "Unit A"],
    mode: "review",
  });
  const candidates = [
    candidate("other unit", { unit: "Unit C", mode: "review" }),
    candidate("other mode", { units: ["Unit A", "Unit B"], mode: "attempt" }),
    selected,
  ];
  assert.deepEqual(
    resolveRecordReplacement(
      identity({ units: ["Unit A", "Unit B"], mode: "review" }),
      candidates,
    ),
    {
      predecessor: selected,
    },
  );
});

test("binds the exact tutorial and issued assignment independently of a Task title", async (t) => {
  const fixture = await moduleFixture(t);
  const area = "70 Learning/20 Tutorials";
  await mkdir(join(fixture.root, area, "records"), { recursive: true });
  const tutorial = "Tutorial 03 Extra";
  const ordinary = "Tutorial 03";
  const legacyQuestions = "20 Tutorials/AA1234_Tutorial_04_Questions.md";
  const legacyKey = "20 Tutorials/AA1234_Tutorial_04_Solutions.md";
  const pathFor = (name: string) => `20 Tutorials/${name}.md`;
  const evidence = (file: string) => ({
    file,
    locator: "Q1",
    sha256: sha256(sourceBytes),
  });
  for (const file of [
    pathFor(ordinary),
    pathFor(tutorial),
    legacyQuestions,
    legacyKey,
  ])
    await fixture.write(file, sourceBytes);
  await fixture.write(
    "00 Module Admin/40 Source Map.json",
    JSON.stringify({
      units: ["01 Sets", "02 Maps"].map((unit) => ({
        unit,
        source: {
          topics: ["Sets"],
          lectures: [],
          textbook: [],
          tutorials: [
            ...(unit === "01 Sets" ? [legacyQuestions, legacyKey] : []),
            ...(unit === "01 Sets" ? [ordinary, tutorial] : [tutorial]).map(
              (block) => ({
                block,
                exercises: "Q1",
                sources: [
                  { file: pathFor(block), locator: "Q1", role: "questions" },
                ],
              }),
            ),
          ],
        },
      })),
    }),
  );
  const artifact = (name: string) => ({
    path: `${area}/${name}/Work_Attempt.md`,
    role: "attempt" as const,
    sha256: sha256(attemptBytes),
  });
  for (const name of [ordinary, tutorial, "Assignment 01"])
    await fixture.write(artifact(name).path, attemptBytes);
  const { intent } = fixture;
  const base = {
    ...intent.record,
    scope: {
      area: "20 Tutorials" as const,
      units: [],
      target: "Tutorial 3 Extra",
    },
    sources: [evidence(pathFor(tutorial))],
    artifacts: [artifact(tutorial)],
  };
  const run = (record: SessionRecord, title = "Renamed Task") =>
    publishRecord({
      ...fixture,
      intent: admitted({ ...intent, kind: "tutorial", title, record }),
    });
  await assert.rejects(
    run({ ...base, sources: [evidence(pathFor(ordinary))] }),
    /outside the selected Module Source Map/u,
  );
  await assert.rejects(
    run({ ...base, artifacts: [artifact(ordinary)] }),
    /outside its selected work home/u,
  );
  const result = await run(base);
  assert.match(
    await readFile(join(fixture.root, result.path), "utf8"),
    /target: Tutorial 3 Extra/u,
  );

  const legacy = {
    ...base,
    scope: { ...base.scope, target: legacyQuestions },
    status: "complete" as const,
    sources: [evidence(legacyQuestions)],
    artifacts: [],
    outstanding: [],
  };
  await assert.rejects(
    run({ ...legacy, scope: { ...legacy.scope, target: "Tutorial 04" } }),
    /listed tutorial path/u,
  );
  await assert.rejects(
    run({
      ...legacy,
      scope: { ...legacy.scope, target: legacyKey },
      sources: [evidence(legacyKey)],
    }),
    /exact issued questions/u,
  );
  await run(legacy);

  const assignmentBrief = "30 Assessments/50 Assignments/Assignment 01.md";
  await fixture.write(assignmentBrief, sourceBytes);
  const assigned = {
    ...base,
    scope: { ...base.scope, target: "Assignment 01", assignmentBrief },
    sources: [evidence(assignmentBrief)],
    artifacts: [artifact("Assignment 01")],
  };
  await assert.rejects(
    run({ ...assigned, sources: [] }),
    /exact work folder and its issued brief/u,
  );
  await run(assigned, "Owner’s renamed Assignment Task");
});

test("meeting records bind source IDs and append only the exact Research Map links", async (t) => {
  const fixture = await researchFixture(t);
  const scope = fixture.intent.record.scope;
  assert("meeting" in scope);
  const invalid = admitted({
    ...fixture.intent,
    record: { ...fixture.intent.record, scope: { ...scope, thread: "other" } },
  });
  await assert.rejects(
    publishRecord({ ...fixture, intent: invalid }),
    /existing Research Map thread/u,
  );
  assert.deepEqual(await readdir(join(fixture.root, learning, "records")), []);
  const result = await publishRecord(fixture);
  assert.equal(result.path, `${learning}/records/0001-closure-example-3.md`);
  const contents = await readFile(join(fixture.root, result.path), "utf8");
  assert.match(contents, /basis: source\b/u);
  assert.match(contents, /sourceId: background\b/u);
  const path = join(fixture.root, researchMap);
  const actual = JSON.parse(await readFile(path, "utf8"));
  const expected = {
    threads: [
      {
        ...mapSeed.threads[0],
        meeting_work: [
          {
            meeting: `20 Supervisor Meetings/${meeting}/Meeting.md`,
            status: "active",
            learning_units: [`${learning}/01 Closure`],
            exercise_sets: [],
            session_records: [result.path],
          },
        ],
      },
    ],
  };
  assert.deepEqual(actual, expected);
  const [thread] = actual.threads;
  assert(thread);
  thread.progress = "Owner edited an unrelated field.";
  await fixture.write(researchMap, JSON.stringify(actual));
  assert.deepEqual(await publishRecord(fixture), result);
  assert.equal(await readFile(path, "utf8"), JSON.stringify(actual));
  const [work] = thread.meeting_work;
  assert(work);
  work.session_records = [];
  await fixture.write(researchMap, JSON.stringify(actual));
  await assert.rejects(publishRecord(fixture), /links have drifted/u);
  assert.equal(await readFile(path, "utf8"), JSON.stringify(actual));
});

test("Research closeout preserves actual work and exact Task identity on replay", async (t) => {
  const fixture = await researchFixture(t);
  const intent = admitted({
    ...fixture.intent,
    task: { name: "track", listId: "bound-list", taskId: "bound-task" },
    actual: {
      kind: "reported",
      date: fixture.intent.date,
      timezone: "Asia/Singapore",
      minutes: 25,
      ownerTurn: "owner-turn",
    },
    record: {
      ...fixture.intent.record,
      next: "Revisit this candidate before requesting adoption.",
    },
  });
  const result = await publishRecord({ ...fixture, intent });
  const current = await readFile(join(fixture.root, result.path), "utf8");
  assert.match(current, /Finish session: private-session/u);
  assert.match(current, /Finish activity: closure/u);
  assert.match(current, /Actual effort: reported/u);
  assert.match(current, /Bound Task: bound-task/u);
  assert.doesNotMatch(
    current,
    /private-evidence|owner-turn|## Promotion candidates/u,
  );
  assert.match(current, /Actual duration: 25 min .*owner-reported, unplaced/u);
  assert.equal(result.sha256, sha256(current));
  assert.deepEqual(
    await publishRecord({ ...fixture, intent, existing: result }),
    result,
  );
  assert.equal(
    await readFile(join(fixture.root, result.path), "utf8"),
    current,
  );
});

test("resumes allocated numbering without overwriting a competing record", async (t) => {
  const fixture = await moduleFixture(t);
  await withCompiler(fixture.base, "exit 7\n", () =>
    assert.rejects(publishRecord(fixture), /working C compiler/u),
  );
  const path = `${lectureRecords}/0001-01-sets-definition-2.md`;
  await fixture.write(path, "Unrelated owner bytes");
  await assert.rejects(
    publishRecord(fixture),
    /differs from the published bytes/u,
  );
  assert.equal(
    await readFile(join(fixture.root, path), "utf8"),
    "Unrelated owner bytes",
  );
  await unlink(join(fixture.root, path));
  const collision = `${lectureRecords}/0001-local.md`;
  await fixture.write(collision, "Another local record");
  await assert.rejects(publishRecord(fixture), /number is already in use/u);
  assert.equal(
    await readFile(join(fixture.root, collision), "utf8"),
    "Another local record",
  );
  await unlink(join(fixture.root, collision));
  assert.equal((await publishRecord(fixture)).path, path);
});

test("resumes a record after failed Map dispatch and preserves newer owner edits", async (t) => {
  const fixture = await researchFixture(t);
  const map = join(fixture.root, researchMap);
  const original = await readFile(map, "utf8");
  await withCompiler(
    fixture.base,
    `
"$AOS_TEST_REAL_CC" "$@" || exit "$?"
for arg do output="$arg"; done
mv "$output" "$output.real"
cat > "$output" <<'NATIVE'
#!/bin/sh
case "$3" in
  .swap-*) exit 7 ;;
esac
exec "$0.real" "$@"
NATIVE
chmod 700 "$output"
`,
    () =>
      assert.rejects(
        publishRecord(fixture),
        /Could not confirm academic publication/u,
      ),
  );
  const names = await readdir(join(fixture.root, learning, "records"));
  assert.deepEqual(names, ["0001-closure-example-3.md"]);
  assert.equal(await readFile(map, "utf8"), original);
  const latest = {
    threads: [{ ...mapSeed.threads[0], progress: "New owner edit." }],
  };
  await fixture.write(researchMap, JSON.stringify(latest));
  const result = await publishRecord(fixture);
  assert.deepEqual(
    await readdir(join(fixture.root, learning, "records")),
    names,
  );
  const projection = JSON.parse(
    await readFile(join(fixture.root, researchMap), "utf8"),
  );
  assert.equal(projection.threads[0].progress, "New owner edit.");
  assert.deepEqual(projection.threads[0].meeting_work[0].session_records, [
    result.path,
  ]);
});

test("reconciles an exchange that succeeded without a native receipt", async (t) => {
  const fixture = await researchFixture(t);
  const map = join(fixture.root, researchMap);
  const original = await readFile(map, "utf8");
  await withCompiler(
    fixture.base,
    `
"$AOS_TEST_REAL_CC" "$@" || exit "$?"
for arg do output="$arg"; done
mv "$output" "$output.real"
cat > "$output" <<'NATIVE'
#!/bin/sh
if [ "$1" = exchange ]; then
  "$0.real" "$@" >/dev/null || exit "$?"
  exit 7
fi
exec "$0.real" "$@"
NATIVE
chmod 700 "$output"
`,
    () =>
      assert.rejects(
        publishRecord(fixture),
        /Could not confirm academic publication/u,
      ),
  );
  const captures = (await readdir(dirname(map))).filter((name) =>
    name.startsWith(".swap-"),
  );
  const [name] = captures;
  assert(name && captures.length === 1);
  const capture = join(dirname(map), name);
  assert.equal(await readFile(capture, "utf8"), original);
  const observed = await readFile(map, "utf8");
  assert.match(observed, /0001-closure-example-3\.md/u);
  await publishRecord(fixture);
  assert.equal(await readFile(map, "utf8"), observed);
  await assert.rejects(readFile(capture), /ENOENT/u);
});

test("retains a competing in-place Map edit captured during exchange", async (t) => {
  const fixture = await researchFixture(t);
  const map = join(fixture.root, researchMap);
  const competingFile = join(fixture.base, "competing-map.json");
  const competing = JSON.stringify({
    threads: [
      {
        ...mapSeed.threads[0],
        progress: "Owner changed the exact live inode.",
      },
    ],
  });
  await writeFile(competingFile, competing);
  await withCompiler(
    fixture.base,
    `
"$AOS_TEST_REAL_CC" "$@" || exit "$?"
for arg do output="$arg"; done
mv "$output" "$output.real"
cat > "$output" <<'NATIVE'
#!/bin/sh
if [ "$1" = exchange ]; then
  cat "$AOS_TEST_COMPETING_MAP" > "$AOS_TEST_LIVE_MAP" || exit "$?"
fi
exec "$0.real" "$@"
NATIVE
chmod 700 "$output"
`,
    () =>
      assert.rejects(
        publishRecord(fixture),
        /Concurrent edit or incomplete exchange/u,
      ),
    {
      AOS_TEST_COMPETING_MAP: competingFile,
      AOS_TEST_LIVE_MAP: map,
    },
  );
  const captures = (await readdir(dirname(map))).filter((name) =>
    name.startsWith(".swap-"),
  );
  const [name] = captures;
  assert(name && captures.length === 1);
  const capture = join(dirname(map), name);
  assert.equal(await readFile(capture, "utf8"), competing);
  await assert.rejects(
    publishRecord(fixture),
    /Concurrent edit or incomplete exchange/u,
  );
  assert.equal(await readFile(capture, "utf8"), competing);

  const linked = JSON.parse(await readFile(map, "utf8"));
  linked.threads[0].progress = "Another owner edit after exchange.";
  const newer = JSON.stringify(linked);
  await writeFile(map, newer);
  await assert.rejects(
    publishRecord(fixture),
    /Concurrent edit or incomplete exchange/u,
  );
  assert.equal(await readFile(map, "utf8"), newer);
  assert.equal(await readFile(capture, "utf8"), competing);
});

async function withCompiler(
  base: string,
  wrapper: string,
  run: () => Promise<unknown>,
  variables: Readonly<Record<string, string>> = {},
) {
  const bin = join(base, "compiler");
  const realCompiler = execFileSync("which", ["cc"], {
    encoding: "utf8",
  }).trim();
  await mkdir(bin);
  await writeFile(join(bin, "cc"), `#!/bin/sh\n${wrapper}`, { mode: 0o700 });
  const values = {
    ...variables,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    AOS_TEST_REAL_CC: realCompiler,
  };
  const previous = Object.keys(values).map(
    (key) => [key, process.env[key]] as const,
  );
  try {
    Object.assign(process.env, values);
    await run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
