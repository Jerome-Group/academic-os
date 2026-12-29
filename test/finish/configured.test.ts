import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../../src/checksum.js";
import { loadCohortTasksConfig } from "../../src/commands/load-cohort-tasks-config.js";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import {
  isConfiguredFinishContinuation,
  runConfiguredFinish,
} from "../../src/finish/configured.js";
import { withFinishJournal } from "../../src/finish/journal.js";
import { openRecordState } from "../../src/finish/record-state.js";
import { publishRecord } from "../../src/finish/records.js";
import {
  type ClockRequest,
  type FinishIntent,
  parseFinishRequest,
  type SessionRecord,
} from "../../src/finish/request.js";
import { readFinalPapers } from "../../src/learning-materials/final-papers.js";
import {
  readFinalReviewRecords,
  readFinalStudyRecords,
} from "../../src/learning-materials/final-review-records.js";
import { configuredTaskTarget } from "../../src/tasks/configured-task-targets.js";
import { applyConfiguredTaskMutation } from "../../src/tasks/configured-task-timing.js";
import { createFileTaskLifecycleStore } from "../../src/tasks/file-task-lifecycle-store.js";
import {
  createGoogleTaskRefreshReader,
  type TasksHttpRequest,
  type TasksRequester,
} from "../../src/tasks/google-tasks-client.js";
import { readTaskRegister } from "../../src/tasks/read-task-register.js";
import { taskExecutionSnapshot } from "../../src/tasks/task-execution-plan.js";
import type { LiveTask } from "../../src/tasks/types.js";
import { editModuleDefinition } from "../fixtures/module-controls.js";

const moduleTarget = { semester: "Y2S1", module: "MH2100" };
const researchTarget = { researchProject: "synthetic" };
const definitionPath = "00 Module Admin/10 Module Definition.json";
const moduleRegister = "00 Module Admin/30 Task Register.json";
const moduleArea = "70 Learning/10 Lectures";
const source = "10 Learning Materials/10 Lecture Materials/Example.md";
const sourceText = "Issued source for the synthetic exercise.\n";
const researchMap = "00 Project Admin/40 Research Map.json";
const meeting = "2026-12-20 Example";
const projectWork = `20 Supervisor Meetings/${meeting}`;
const projectDefinition = "00 Project Admin/10 Project Definition.json";
const listId = "exact-list";
const taskId = "exact-task";
const completedAt = "2026-12-26T04:15:00.000Z";
const notes = "Provider note must stay private.";
const originalTask: LiveTask = {
  id: taskId,
  title: "01 Sets",
  notes,
  due: "2026-12-26T00:00:00.000Z",
  status: "needsAction",
};

class Provider implements TasksRequester {
  tasks = [structuredClone(originalTask)];
  titles = [{ id: listId, title: "MH2100" }];
  available = true;
  afterList?: (count: number) => Promise<void>;
  afterPatch?: () => void;
  afterPost?: () => void;
  requests: TasksHttpRequest[] = [];
  listCount = 0;

  async request<T>(request: TasksHttpRequest): Promise<{ data: T }> {
    this.requests.push(request);
    if (!this.available) throw new Error("Private fixture request failure.");
    if (request.url.endsWith("/users/@me/lists"))
      return { data: { items: this.titles } as T };
    if (!request.url.includes(`/lists/${listId}/tasks`))
      throw new Error("Wrong list");
    if (request.method === "POST") {
      const task = {
        ...request.data,
        id: "created-task",
        status: "needsAction",
      } satisfies LiveTask;
      this.tasks.push(task);
      this.afterPost?.();
      return { data: task as T };
    }
    if (request.method === "DELETE") {
      const task = this.tasks.find(({ id }) => request.url.endsWith(`/${id}`));
      assert(task);
      task.deleted = true;
      return { data: {} as T };
    }
    if (request.method === "PATCH") {
      const task = this.tasks.find(({ id }) => request.url.endsWith(`/${id}`));
      assert(task);
      Object.assign(task, request.data);
      if (request.data?.status === "completed") task.completed = completedAt;
      this.afterPatch?.();
      return { data: {} as T };
    }
    if (request.url.endsWith("/tasks")) {
      assert(
        request.params?.showAssigned &&
          request.params.showCompleted &&
          request.params.showHidden &&
          request.params.showDeleted,
      );
      const response = structuredClone(this.tasks);
      await this.afterList?.(++this.listCount);
      return { data: { items: response } as T };
    }
    const task = this.tasks.find(({ id }) => request.url.endsWith(`/${id}`));
    assert(task);
    return { data: structuredClone(task) as T };
  }

  writes() {
    return this.requests.filter(({ method }) => method !== "GET");
  }
}

async function fixture(t: TestContext, withTasks = true) {
  const base = await realpath(await mkdtemp(join(tmpdir(), "aos-finish-")));
  t.after(() => rm(base, { recursive: true, force: true }));
  const driveMount = join(base, "Drive");
  const stateRoot = join(base, "State");
  const moduleRoot = join(driveMount, "Semester", "MH2100");
  const projectRoot = join(driveMount, "Research", "Example Project");
  const configPath = join(base, "config.json");
  await mkdir(stateRoot, { mode: 0o700 });
  const config = {
    driveMount,
    stateRoot,
    activeSemester: "Y2S1",
    semesters: {
      Y2S1: { root: "Semester", status: "active", modules: ["MH2100"] },
    },
    research: {
      root: "Research",
      projects: { synthetic: { folder: "Example Project", status: "active" } },
    },
    ...(withTasks && {
      tasks: {
        credentials: {
          scheduledRead: join(base, "readonly"),
          interactiveWrite: join(base, "writer"),
        },
      },
    }),
  };
  await writeFile(configPath, JSON.stringify(config));
  async function write(root: string, path: string, content: string | object) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(
      join(root, path),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  const moduleWrite = (path: string, content: string | object) =>
    write(moduleRoot, path, content);
  const projectWrite = (path: string, content: string | object) =>
    write(projectRoot, path, content);
  const definition = editModuleDefinition();
  await moduleWrite(definitionPath, definition);
  await moduleWrite(moduleRegister, {
    list_id: listId,
    tasks: [
      {
        task_id: taskId,
        title: originalTask.title,
        notes,
        do_date: "2026-12-26",
        status: "open",
      },
    ],
  });
  await moduleWrite(source, sourceText);
  await moduleWrite(moduleControlPaths.sourceMap, {
    units: [
      {
        unit: "01 Sets",
        source: {
          topics: ["Sets"],
          lectures: [source],
          textbook: [],
          tutorials: [],
        },
      },
    ],
  });
  await moduleWrite(
    `${moduleArea}/records/0007-prior.md`,
    "---\ndate: 2026-12-19\n---\n## Next\nRead Definition 2.\n",
  );
  const moduleRecord: SessionRecord = {
    scope: { area: "10 Lectures", units: ["01 Sets"] },
    status: "complete",
    covered: "Worked through Definitions 1 and 2 with checked examples.",
    next: "Work through Example 3.",
    sources: [
      {
        file: source,
        locator: "Definitions 1 and 2",
        sha256: sha256(sourceText),
      },
    ],
    artifacts: [],
    outstanding: [],
  };
  const moduleIntent: FinishIntent = {
    action: "commit",
    target: moduleTarget,
    definitionSha256: sha256(definition),
    sessionId: "module-session",
    activityId: "lecture",
    evidenceRef: "session-work-1",
    date: "2026-12-26",
    title: "01 Sets",
    kind: "lecture",
    record: moduleRecord,
    actual: {
      kind: "reported",
      date: "2026-12-26",
      timezone: "Asia/Singapore",
      minutes: 25,
      overlap: "disjoint",
      ownerTurn: "reported-1",
    },
    ...(withTasks && { task: { name: "complete", listId, taskId } }),
  };
  const provider = new Provider();
  const run = (request: unknown) =>
    runConfiguredFinish({
      configPath,
      request,
      requesters: { read: provider, write: provider },
    });
  const resume = (intent = moduleIntent) =>
    run({
      action: "resume",
      target: intent.target,
      sessionId: intent.sessionId,
      activityId: intent.activityId,
    });
  return {
    config,
    configPath,
    moduleRoot,
    stateRoot,
    projectRoot,
    moduleWrite,
    projectWrite,
    moduleIntent,
    moduleRecord,
    provider,
    run,
    resume,
    definition,
  };
}

const localMorning = (day: string, start: string, end: string) => ({
  start: `${day}T${start}+08:00`,
  end: `${day}T${end}+08:00`,
  timezone: "Asia/Singapore",
});

function nativeRequest(
  intent: FinishIntent,
  digest: string,
  interval: ClockRequest["interval"],
  selectedTaskId = taskId,
  slot = 0,
) {
  return {
    action: "clock" as const,
    target: intent.target,
    sessionId: intent.sessionId,
    activityId: intent.activityId,
    digest,
    taskId: selectedTaskId,
    slot,
    source: "computer-use" as const,
    nonrecurring: true as const,
    observedAt: new Date().toISOString(),
    interval,
  };
}

describe("configured Finish", { concurrency: 3 }, () => {
  test("exact Finish inspection keeps full freshness and unrelated pending work", async (t) => {
    const f = await fixture(t);
    const pending = await f.run(f.moduleIntent);
    assert.equal(pending.issue?.code, "native-clock-pending");
    const inspect = { action: "inspect", target: moduleTarget };
    const full = await f.run(inspect);
    const selected = await f.run({ ...inspect, taskId });
    assert.deepEqual(selected, full);
    assert.equal(selected.tasks?.freshness, "fresh");
    assert.equal(selected.page?.pendingCount, 1);
    assert.equal(selected.pending?.[0]?.digest, pending.receipt?.digest);

    const missing = await f.run({ ...inspect, taskId: "other-task" });
    assert.equal(missing.tasks?.freshness, "fresh");
    assert.equal(missing.tasks?.count, 1);
    assert.deepEqual(missing.tasks?.entries, []);
    assert.deepEqual(missing.pending, full.pending);
    assert.deepEqual(missing.page, full.page);

    f.provider.tasks.push({ id: "other-task", title: "Unmirrored Task" });
    const drift = await f.run({ ...inspect, taskId });
    assert.equal(drift.tasks?.freshness, "stale");
    assert.equal(drift.tasks?.issue, "stale-task-register");
    assert.deepEqual(drift.tasks?.entries, selected.tasks?.entries);

    f.provider.titles = [{ id: "other-list", title: "MH2100" }];
    const mismatched = await f.run({ ...inspect, taskId });
    assert.equal(mismatched.tasks?.freshness, "register-only");
    assert.equal(mismatched.tasks?.issue, "task-list-mismatch");
    assert.equal(f.provider.writes().length, 1);
  });

  const issuedFinal = {
    title: `${moduleTarget.module} 24/25 Final`,
    questions: `30 Assessments/40 Finals/${moduleTarget.module}_Final_2024-2025_Questions.pdf`,
  };

  test("replays an untyped pre-upgrade final receipt without altering bytes or granting credit", async (t) => {
    const f = await fixture(t, false);
    const { questions, title } = issuedFinal;
    const pdf = "%PDF-1.4\nLegacy receipt fixture.\n";
    await f.moduleWrite(questions, pdf);
    await mkdir(join(f.moduleRoot, "70 Learning/40 Past Papers/records"), {
      recursive: true,
    });
    const { actual: _actual, ...previous } = f.moduleIntent;
    const legacy: FinishIntent = {
      ...previous,
      title,
      kind: "past-assessment",
      record: {
        ...f.moduleRecord,
        scope: { area: "40 Past Papers", target: questions, units: [] },
        sources: [
          { file: questions, locator: "Issued questions", sha256: sha256(pdf) },
        ],
      },
    };
    const fresh = await f.run({
      ...legacy,
      task: { name: "complete", listId, taskId },
    });
    assert.equal(fresh.issue?.code, "final-attempt-evidence-required");
    assert.equal(fresh.receipt, undefined);
    assert.equal(f.provider.writes().length, 0);
    const publication = await publishRecord({
      root: f.moduleRoot,
      stateRoot: f.stateRoot,
      intent: legacy,
    });
    const original = await readFile(
      join(f.moduleRoot, publication.path),
      "utf8",
    );
    assert.match(original, new RegExp(`target: ${questions}`, "u"));
    assert.doesNotMatch(original, /study_evidence:|mode:/u);
    await withFinishJournal(f.stateRoot, async (journal) => {
      const prepared = journal.prepare(legacy);
      journal.done(journal.recorded(prepared, publication), undefined);
    });
    const resumed = await f.resume(legacy);
    assert.equal(resumed.outcome, "applied", JSON.stringify(resumed));
    assert.deepEqual(resumed.receipt?.record, publication);
    assert.equal(
      await readFile(join(f.moduleRoot, publication.path), "utf8"),
      original,
    );
    assert.deepEqual(
      (
        await readFinalStudyRecords(
          f.moduleRoot,
          questions,
          await readFinalPapers(f.moduleRoot, moduleTarget.module),
        )
      ).map(({ studyEvidence }) => studyEvidence),
      ["unknown"],
    );
  });

  test("configured Finish retires exact final Tasks without claiming academic coverage or time", async (t) => {
    const f = await fixture(t);
    const { questions, title } = issuedFinal;
    const review = `${title} Review`;
    const path = "70 Learning/40 Past Papers/records/0001-historical.md";
    const pdf = "%PDF-1.4\nSynthetic retirement paper.\n";
    const historical = [
      "---",
      `target: ${title}`,
      "kind: session",
      "date: 2026-12-26",
      "status: complete",
      "mode: final-review",
      "task_id: original-review",
      "sources:",
      `  - file: ${questions}`,
      "---",
      "Retained original, independent of Task status.",
      "",
    ].join("\n");
    await f.moduleWrite(questions, pdf);
    await f.moduleWrite(path, historical);
    f.provider.tasks = [
      { ...originalTask, title },
      {
        id: "original-review",
        title: review,
        status: "completed",
        completed: completedAt,
      },
    ];
    const register = {
      list_id: listId,
      tasks: [
        {
          task_id: taskId,
          title,
          status: "open",
          notes,
          do_date: "2026-12-26",
          provenance: { assessment: questions },
        },
        {
          task_id: "original-review",
          title: review,
          status: "completed",
          provenance: { assessment: questions },
        },
      ],
    };
    await f.moduleWrite(moduleRegister, register);
    const forward = {
      ...f.moduleIntent,
      actual: undefined,
      activityId: "administrative-attempt",
      evidenceRef: "synthetic-retirement",
      title,
      kind: "past-assessment",
      retirement: {
        action: "close-open",
        mode: "attempt",
        ownerRef: "explicit synthetic owner instruction",
        studyEvidence: "unknown",
      },
      record: {
        ...f.moduleRecord,
        scope: { area: "40 Past Papers", units: [], target: questions },
        status: "parked",
        covered: "No verified attempt.",
        next: "Owner retired the outstanding practice.",
        sources: [
          { file: questions, locator: "Issued paper", sha256: sha256(pdf) },
        ],
      },
    } as const;
    const correction = {
      ...forward,
      activityId: "administrative-review",
      evidenceRef: "synthetic-historical-correction",
      title: review,
      kind: "final-review",
      retirement: {
        ...forward.retirement,
        action: "record-completed",
        mode: "review",
        studyEvidence: "preparation",
        predecessor: { path, sha256: sha256(historical) },
      },
      task: { name: "track", listId, taskId: "original-review" },
      record: { ...forward.record, covered: "Preparation only." },
    } as const;
    await t.test(
      "a published partial entry yields to its exact administrative successor",
      async (t) => {
        const prior = await fixture(t);
        await prior.moduleWrite(questions, pdf);
        await mkdir(
          join(prior.moduleRoot, "70 Learning/40 Past Papers/records"),
          { recursive: true },
        );
        await prior.moduleWrite(moduleRegister, register);
        prior.provider.tasks = structuredClone(f.provider.tasks);
        const partial = await prior.run({
          ...correction,
          retirement: undefined,
          task: undefined,
          activityId: "earlier-review",
          evidenceRef: "earlier-review",
          record: { ...correction.record, status: "partial" },
        });
        const predecessor = partial.receipt?.record;
        assert(predecessor, JSON.stringify(partial));
        const sessionId = "later-session";
        const successor = await prior.run({
          ...correction,
          sessionId,
          retirement: { ...correction.retirement, predecessor },
        });
        assert.equal(successor.outcome, "applied", JSON.stringify(successor));
        const readBack = () =>
          prior.run({
            sessionId,
            action: "inspect",
            target: moduleTarget,
            recordCursor: { area: "40 Past Papers", target: questions },
          });
        assert.equal(
          (await readBack()).latestRecord?.path,
          successor.receipt?.record?.path,
        );
        await prior.moduleWrite(
          predecessor.path,
          "Edited in the original session.",
        );
        const drift = await readBack();
        assert.equal(drift.latestRecord, undefined);
        assert(
          drift.observations?.some(({ code }) => code === "prior-record-drift"),
        );
      },
    );
    await assert.rejects(
      f.run({
        ...forward,
        retirement: { ...forward.retirement, ownerRef: "" },
      }),
      { code: "invalid-arguments" },
    );
    await assert.rejects(f.run({ ...forward, actual: f.moduleIntent.actual }), {
      code: "invalid-arguments",
    });
    const wrongMode = await f.run({
      ...forward,
      activityId: "wrong-mode",
      evidenceRef: "wrong-mode",
      kind: "final-review",
      retirement: { ...forward.retirement, mode: "review" },
    });
    assert.equal(wrongMode.issue?.code, "retirement-task-mismatch");
    assert.equal(wrongMode.receipt, undefined);
    const foreign = historical.replace(
      "task_id:",
      "task_list_id: other-list\ntask_id:",
    );
    await f.moduleWrite(path, foreign);
    const wrongPredecessor = await f.run({
      ...correction,
      retirement: {
        ...correction.retirement,
        predecessor: { path, sha256: sha256(foreign) },
      },
    });
    assert.equal(wrongPredecessor.issue?.code, "record-unverified");
    assert.equal(wrongPredecessor.receipt?.record, undefined);
    await f.moduleWrite(path, historical);
    const mistyped = await f.run({
      ...correction,
      supersedes: wrongPredecessor.receipt?.digest,
      retirement: {
        ...correction.retirement,
        predecessor: { path, sha256: sha256("wrong bytes") },
      },
    });
    assert.equal(mistyped.issue?.code, "record-unverified");
    assert.equal(mistyped.receipt?.revision, 2);
    assert.deepEqual(
      await readFinalReviewRecords(
        f.moduleRoot,
        questions,
        await readFinalPapers(f.moduleRoot, moduleTarget.module),
      ),
      [],
    );
    assert.equal(f.provider.writes().length, 0);
    const inspect = () =>
      f.run({
        action: "inspect",
        target: moduleTarget,
        recordCursor: { area: "40 Past Papers", target: questions },
      });
    const before = await inspect();
    const recovered = { ...correction, supersedes: mistyped.receipt?.digest };
    const recorded = await f.run(recovered);
    assert.equal(recorded.outcome, "applied", JSON.stringify(recorded));
    assert.equal(recorded.task?.completedAt, completedAt);
    assert.equal(recorded.clock, undefined);
    assert.equal(await readFile(join(f.moduleRoot, path), "utf8"), historical);
    const after = await inspect();
    assert.equal(after.latestRecord?.path, recorded.receipt?.record?.path);
    assert.deepEqual(after.effort, before.effort);
    assert.equal(after.pending?.length ?? 0, 0);
    const duplicate = await f.run({
      ...correction,
      activityId: "other-activity",
      evidenceRef: "other-evidence",
    });
    assert.equal(duplicate.issue?.code, "finish-intent-conflict");
    const forbidden = await f.run({
      ...correction,
      supersedes: recorded.receipt?.digest,
    });
    assert.equal(forbidden.issue?.code, "finish-intent-conflict");
    await f.moduleWrite(path, `${historical}Manual edit.\n`);
    assert(
      (await inspect()).observations?.some(
        ({ code }) => code === "prior-record-drift",
      ),
    );
    await f.moduleWrite(path, historical);

    const prepared = f.provider.listCount + 2;
    f.provider.afterList = async (count) => {
      if (count === prepared)
        f.provider.tasks[0] = {
          ...originalTask,
          title,
          etag: "changed-before-send",
        };
    };
    const stale = await f.run(forward);
    assert.equal(stale.issue?.code, "stale-snapshot", JSON.stringify(stale));
    assert.equal(stale.receipt?.phase, "planned");
    assert.equal(f.provider.writes().length, 0);
    const retried = { ...forward, supersedes: stale.receipt?.digest };
    const changed = await f.run({
      ...retried,
      retirement: { ...forward.retirement, ownerRef: "another request" },
    });
    assert.equal(changed.issue?.code, "finish-intent-conflict");
    const result = await f.run(retried);
    assert.equal(result.outcome, "applied", JSON.stringify(result));
    assert.equal(result.task?.taskId, taskId);
    assert.equal(result.clock, undefined);
    assert.notEqual(result.receipt?.record?.path, stale.receipt?.record?.path);
    assert.equal(
      (await f.run(retried)).receipt?.record?.path,
      result.receipt?.record?.path,
    );
    assert.deepEqual(
      f.provider.writes().map(({ data }) => data),
      [{ status: "completed" }],
    );
    assert.equal(f.provider.tasks[0]?.notes, notes);
    assert.equal(f.provider.tasks[0]?.due, originalTask.due);
    assert.deepEqual(
      await readFinalReviewRecords(
        f.moduleRoot,
        questions,
        await readFinalPapers(f.moduleRoot, moduleTarget.module),
      ),
      [],
    );
    const records = await readFinalStudyRecords(
      f.moduleRoot,
      questions,
      await readFinalPapers(f.moduleRoot, moduleTarget.module),
    );
    assert.deepEqual(
      records.map(({ mode, studyEvidence, retirement, taskId }) => [
        mode,
        studyEvidence,
        retirement,
        taskId,
      ]),
      [
        ["review", "preparation", "record-completed", "original-review"],
        ["attempt", "unknown", "close-open", taskId],
      ],
    );
    assert.equal(
      records.some((record) => record.path === path),
      false,
    );
  });

  test("configured Finish completes only the explicitly selected Final Review paper and Task", async (t) => {
    const finals = "30 Assessments/40 Finals";
    const stem = `${moduleTarget.module}_Final_2024_Makeup`;
    const paperTitle = `${moduleTarget.module} 24/25 Final`;
    const reviewTitle = `${paperTitle} Review`;
    const questions = `${finals}/${stem}_Questions.pdf`;
    const alternate = `${finals}/${moduleTarget.module}_Final_2024-2025_Semester_1_Questions.pdf`;
    await t.test(
      "exact provenance resolves a colliding review title",
      async (t) => {
        await check(t, reviewTitle, questions, true, {
          selectedPaper: paperTitle,
          replay: true,
        });
      },
    );
    await t.test(
      "an exact question path resolves an unbound colliding title",
      async (t) => {
        await check(t, reviewTitle, undefined, true);
      },
    );
    await t.test(
      "an ambiguous title alone cannot select an unbound Task",
      async (t) => {
        await check(t, reviewTitle, undefined, false, {
          selectedPaper: paperTitle,
        });
      },
    );
    await t.test(
      "a review request phrase is not a selected Final Review Task",
      async (t) => {
        await check(t, "review MH2100 24/25", undefined, false, {
          collision: false,
        });
      },
    );
    await t.test("a Task bound to the other paper stays open", async (t) => {
      await check(t, reviewTitle, alternate, false, {
        replay: true,
      });
    });
    await t.test(
      "an attempt Task stays open until an explicit switch",
      async (t) => {
        await check(t, paperTitle, questions, false, {
          collision: false,
        });
      },
    );

    await t.test(
      "a completed attempt keeps its status and never becomes a review link",
      async (t) => {
        await check(t, paperTitle, questions, false, {
          collision: false,
          alreadyCompleted: true,
        });
      },
    );

    await t.test(
      "a prepared review refuses a new same-year paper on restart",
      async (t) => {
        await check(t, reviewTitle, undefined, false, {
          collision: false,
          selectedPaper: paperTitle,
          drift: "paper",
        });
      },
    );
    await t.test(
      "a prepared review refuses changed local provenance on restart",
      async (t) => {
        await check(t, reviewTitle, questions, false, {
          drift: "assessment",
        });
      },
    );

    async function check(
      t: TestContext,
      title: string,
      assessment: string | undefined,
      eligible: boolean,
      options: {
        collision?: boolean;
        alreadyCompleted?: boolean;
        selectedPaper?: string;
        drift?: "paper" | "assessment";
        replay?: boolean;
      } = {},
    ) {
      const {
        collision = true,
        alreadyCompleted = false,
        selectedPaper = questions,
        drift,
        replay = false,
      } = options;
      const f = await fixture(t);
      const area = "70 Learning/40 Past Papers";
      const pdf = "%PDF-1.4\nSynthetic fixture\n";
      await f.moduleWrite(questions, pdf);
      const map = join(f.moduleRoot, moduleControlPaths.sourceMap);
      await f.moduleWrite(moduleControlPaths.sourceMap, {
        ...JSON.parse(await readFile(map, "utf8")),
        finals: [{ questions, academic_year: "2024-2025" }],
      });
      if (collision) await f.moduleWrite(alternate, pdf);
      await mkdir(join(f.moduleRoot, area, "records"), { recursive: true });
      const artifacts: SessionRecord["artifacts"] = [];
      for (const role of ["solutions", "concepts"] as const) {
        const name = `${area}/${stem}/Final Review ${role}`;
        const tex = "Synthetic TeX fixture\n";
        await f.moduleWrite(`${name}.tex`, tex);
        await f.moduleWrite(`${name}.pdf`, pdf);
        artifacts.push(
          { path: `${name}.tex`, sha256: sha256(tex), role },
          { path: `${name}.pdf`, sha256: sha256(pdf), role, inspected: true },
        );
      }
      f.provider.tasks = [
        {
          id: taskId,
          title,
          ...(alreadyCompleted
            ? { status: "completed", completed: completedAt }
            : { status: "needsAction" }),
        },
      ];
      const register = {
        list_id: listId,
        tasks: [
          {
            task_id: taskId,
            title,
            status: alreadyCompleted ? "completed" : "open",
            ...(assessment === undefined ? {} : { provenance: { assessment } }),
          },
        ],
      };
      await f.moduleWrite(moduleRegister, register);
      const intent: FinishIntent = {
        ...f.moduleIntent,
        kind: "final-review",
        title: reviewTitle,
        record: {
          ...f.moduleRecord,
          scope: { area: "40 Past Papers", units: [], target: selectedPaper },
          studyEvidence: "reviewed",
          sources: [
            { file: questions, locator: "Question 1", sha256: sha256(pdf) },
          ],
          artifacts,
        },
      };
      if (drift) {
        f.provider.afterList = async (count) => {
          if (count === 3)
            await f.moduleWrite(definitionPath, `${f.definition}\n`);
        };
        const interrupted = await f.run(intent);
        assert.equal(interrupted.issue?.code, "definition-changed");
        assert.equal(interrupted.receipt?.phase, "planned");
        assert.equal(f.provider.writes().length, 0);
        await f.moduleWrite(definitionPath, f.definition);
        delete f.provider.afterList;
        if (drift === "paper") {
          await f.moduleWrite(alternate, pdf);
        } else {
          await f.moduleWrite(moduleRegister, {
            list_id: listId,
            tasks: [
              {
                task_id: taskId,
                title,
                status: "open",
                provenance: { assessment: alternate },
              },
            ],
          });
        }
        const resumed = await f.resume(intent);
        assert.equal(
          resumed.issue?.code,
          drift === "paper"
            ? "final-review-task-mismatch"
            : "recovery-unavailable",
        );
        assert.equal(f.provider.writes().length, 0);
        assert.equal(f.provider.tasks[0]?.status, "needsAction");
        assert.deepEqual(resumed.receipt?.record, interrupted.receipt?.record);

        if (drift === "paper") await unlink(join(f.moduleRoot, alternate));
        else await f.moduleWrite(moduleRegister, register);
        const recovered = await f.resume(intent);
        assert.equal(recovered.issue?.code, "native-clock-pending");
        assert.equal(recovered.task?.completedAt, completedAt);
        assert.equal(f.provider.writes().length, 1);
        assert.deepEqual(
          recovered.receipt?.record,
          interrupted.receipt?.record,
        );
        return;
      }
      const result = await f.run(intent);
      assert.ok(result.receipt?.record, JSON.stringify(result));
      const inspection = await f.run({
        action: "inspect",
        target: moduleTarget,
        recordCursor: { area: "40 Past Papers", target: questions },
      });
      assert.equal(inspection.latestRecord?.path, result.receipt.record.path);
      const papers = await readFinalPapers(f.moduleRoot, "MH2100");
      assert.deepEqual(
        await readFinalReviewRecords(f.moduleRoot, questions, papers),
        [
          {
            path: result.receipt.record.path,
            ...(eligible && { taskId }),
          },
        ],
      );
      assert.equal(
        result.issue?.code,
        eligible ? "native-clock-pending" : "final-review-task-mismatch",
      );
      assert.equal(f.provider.writes().length, Number(eligible));
      assert.equal(
        f.provider.tasks[0]?.status,
        eligible || alreadyCompleted ? "completed" : "needsAction",
      );
      if (alreadyCompleted)
        assert.equal(f.provider.tasks[0]?.completed, completedAt);
      const path = join(f.moduleRoot, result.receipt.record.path);
      const original = await readFile(path, "utf8");
      assert.match(
        original,
        /Actual duration: 25 min .*owner-reported, unplaced/u,
      );
      assert.equal(result.receipt.record.sha256, sha256(original));
      if (!replay && !alreadyCompleted) return;
      const resumed = await f.resume(intent);
      assert.deepEqual(resumed.receipt?.record, result.receipt.record);
      assert.equal(await readFile(path, "utf8"), original);
      assert.equal(resumed.issue?.code, result.issue?.code);
      if (eligible) assert.equal(resumed.task?.completedAt, completedAt);
      if (alreadyCompleted) {
        assert.equal(f.provider.tasks[0]?.status, "completed");
        assert.equal(f.provider.tasks[0]?.completed, completedAt);
      }
      assert.equal(f.provider.writes().length, Number(eligible));
    }
  });

  test("configured Final Attempt binds typed completion to its exact registered paper and Task", async (t) => {
    const { questions, title } = issuedFinal;
    const alternate = questions.replace("2024-2025", "2023-2024");
    const sameYear = questions.replace("_Questions", "_Semester_1_Questions");
    const area = "70 Learning/40 Past Papers";
    const path = `${area}/MH2100_Final_2024-2025/MH2100_Final_2024-2025_Attempt.md`;
    const pdf = "%PDF-1.4\nSynthetic fixture\n";
    const attempt = "Synthetic original attempt.\n";

    for (const scenario of [
      { name: "matched", taskTitle: title, assessment: questions },
      {
        name: "wrong paper",
        taskTitle: title.replace("24/25", "23/24"),
        assessment: alternate,
      },
      {
        name: "wrong mode",
        taskTitle: `${title} Review`,
        assessment: questions,
      },
      { name: "ambiguous title", taskTitle: title, assessment: undefined },
      {
        name: "prepared binding drift",
        taskTitle: title,
        assessment: undefined,
      },
    ]) {
      await t.test(scenario.name, async (t) => {
        const f = await fixture(t);
        await f.moduleWrite(questions, pdf);
        await f.moduleWrite(alternate, pdf);
        const drift = scenario.name === "prepared binding drift";
        if (!drift) await f.moduleWrite(sameYear, pdf);
        await f.moduleWrite(path, attempt);
        await mkdir(join(f.moduleRoot, area, "records"), { recursive: true });
        const { taskTitle, assessment } = scenario;
        f.provider.tasks = [
          { id: taskId, title: taskTitle, status: "needsAction" },
        ];
        await f.moduleWrite(moduleRegister, {
          list_id: listId,
          tasks: [
            {
              task_id: taskId,
              title: taskTitle,
              status: "open",
              ...(assessment && { provenance: { assessment } }),
            },
          ],
        });
        const intent: FinishIntent = {
          ...f.moduleIntent,
          title,
          kind: "past-assessment",
          record: {
            ...f.moduleRecord,
            scope: { area: "40 Past Papers", units: [], target: questions },
            studyEvidence: "attempted",
            sources: [
              { file: questions, locator: "Whole paper", sha256: sha256(pdf) },
            ],
            artifacts: [{ path, role: "attempt", sha256: sha256(attempt) }],
          },
        };
        const eligible = scenario.name === "matched" || drift;
        if (scenario.name === "matched") {
          await assert.rejects(
            f.run({
              ...intent,
              task: {
                name: "create",
                listId,
                title: taskTitle,
                sourceOccurrenceId: "queue-another-task",
                doDate: intent.date,
              },
            }),
            { code: "invalid-arguments" },
          );
          assert.equal(f.provider.writes().length, 0);
        }
        if (drift) {
          f.provider.afterList = async (count) => {
            if (count === 3)
              await f.moduleWrite(definitionPath, `${f.definition}\n`);
          };
          const interrupted = await f.run(intent);
          assert.equal(interrupted.issue?.code, "definition-changed");
          assert.equal(interrupted.receipt?.phase, "planned");
          delete f.provider.afterList;
          await f.moduleWrite(definitionPath, f.definition);
          await f.moduleWrite(sameYear, pdf);
          const refused = await f.resume(intent);
          assert.equal(refused.issue?.code, "final-attempt-task-mismatch");
          assert.deepEqual(
            refused.receipt?.record,
            interrupted.receipt?.record,
          );
          assert.equal(f.provider.writes().length, 0);
          await unlink(join(f.moduleRoot, sameYear));
        }
        const result = drift ? await f.resume(intent) : await f.run(intent);
        assert.equal(
          result.issue?.code,
          eligible ? "native-clock-pending" : "final-attempt-task-mismatch",
        );
        assert.equal(f.provider.writes().length, Number(eligible));
        assert.equal(
          f.provider.tasks[0]?.status,
          eligible ? "completed" : "needsAction",
        );
        assert.ok(result.receipt?.record, JSON.stringify(result));
        const publication = result.receipt.record;
        const papers = await readFinalPapers(f.moduleRoot, moduleTarget.module);
        assert.deepEqual(
          await readFinalStudyRecords(f.moduleRoot, questions, papers),
          [
            {
              path: publication.path,
              mode: "attempt",
              studyEvidence: "attempted",
              ...(eligible && { taskId, taskListId: listId }),
            },
          ],
        );
        assert.deepEqual(
          await readFinalStudyRecords(f.moduleRoot, alternate, papers),
          [],
        );
        const resumed = await f.resume(intent);
        assert.equal(resumed.issue?.code, result.issue?.code);
        assert.deepEqual(resumed.receipt?.record, publication);
        assert.equal(f.provider.writes().length, Number(eligible));
        assert.equal(
          sha256(await readFile(join(f.moduleRoot, publication.path), "utf8")),
          publication.sha256,
        );
        if (!eligible) return;
        await f.moduleWrite(moduleRegister, {
          list_id: listId,
          tasks: [
            {
              task_id: taskId,
              title: taskTitle,
              status: "completed",
              provenance: { assessment: alternate },
            },
          ],
        });
        const changed = await f.resume(intent);
        assert.equal(changed.issue?.code, "final-attempt-task-mismatch");
        assert.deepEqual(changed.receipt?.record, publication);
        assert.equal(f.provider.tasks[0]?.completed, completedAt);
        assert.equal(f.provider.writes().length, 1);
      });
    }
  });

  test("configured Module resumes an interrupted completion and preserves fresh effort and bytes", async (t) => {
    const f = await fixture(t);
    const before = await f.run({ action: "inspect", target: moduleTarget });
    assert.equal(before.definitionSha256, f.moduleIntent.definitionSha256);
    assert.equal(before.latestRecord?.next, "Read Definition 2.");
    assert.equal(before.tasks?.freshness, "fresh");
    assert.equal(JSON.stringify(before).includes(notes), false);
    f.provider.afterPatch = () => {
      f.provider.available = false;
    };
    const interrupted = await f.run(f.moduleIntent);
    assert.equal(interrupted.outcome, "pending", JSON.stringify(interrupted));
    assert.equal(interrupted.receipt?.phase, "planned");
    assert.equal(
      interrupted.receipt?.record?.path,
      `${moduleArea}/records/0008-01-sets.md`,
    );
    assert.equal(interrupted.issue?.code, "readback-unavailable");
    assert.equal(f.provider.writes().length, 1);
    const pending = await f.run({
      action: "inspect",
      target: moduleTarget,
      sessionId: "new-thread",
    });
    assert.equal(pending.pending?.[0]?.activityId, "lecture");
    assert.equal(pending.tasks?.freshness, "register-only");
    f.provider.available = true;
    const settled = await f.resume();
    assert.equal(
      settled.issue?.code,
      "native-clock-pending",
      JSON.stringify(settled),
    );
    assert.equal(settled.task?.completedAt, completedAt);
    assert.equal(settled.effort?.reportedMinutes, 25);
    assert.equal(settled.receipt?.phase, "done");
    const corrected = await f.run({
      ...f.moduleIntent,
      supersedes: settled.receipt?.digest,
      title: "01 Sets clarification",
      actual: { ...f.moduleIntent.actual, minutes: 30 },
    });
    assert.equal(
      corrected.issue?.code,
      "native-clock-pending",
      JSON.stringify(corrected),
    );
    assert.equal(corrected.receipt?.revision, 2);
    assert.equal(corrected.effort?.reportedMinutes, 30);
    assert.equal((await f.run(f.moduleIntent)).outcome, "conflict");
    assert.equal((await f.resume()).task?.completedAt, completedAt);
    assert.equal(f.provider.writes().length, 1);
    const next = await f.run({ action: "inspect", target: moduleTarget });
    assert.equal(
      next.latestRecord?.path,
      `${moduleArea}/records/0009-01-sets-clarification.md`,
    );
    assert.equal(next.latestRecord?.next, f.moduleRecord.next);
    assert.equal(next.pending?.length, 1);
    assert.equal(next.tasks?.freshness, "fresh");
    await f.moduleWrite(next.latestRecord.path, "Changed record bytes");
    const stale = await f.run({
      action: "inspect",
      target: moduleTarget,
      sessionId: "next-thread",
      pendingOffset: 8,
    });
    assert.equal(stale.latestRecord, undefined);
    assert(
      stale.observations?.some(({ code }) => code === "prior-record-drift"),
    );
    const changed = await f.resume();
    assert.equal(changed.outcome, "conflict");
    assert.equal(f.provider.writes().length, 1);
  });

  test("configured inspect keeps the newest Module record across scopes and receipt pages", async (t) => {
    const f = await fixture(t, false);
    const inspect = (sessionId?: string) =>
      f.run({ action: "inspect", target: moduleTarget, sessionId });
    const fresh = await f.run(f.moduleIntent);
    assert.equal(fresh.outcome, "applied", JSON.stringify(fresh));
    const verified = fresh.receipt?.record;
    assert(verified);
    const original = await readFile(join(f.moduleRoot, verified.path), "utf8");
    for (let i = 0; i < 9; i += 1) {
      const historical = await f.run({
        ...f.moduleIntent,
        action: i === 0 ? "commit" : "plan",
        sessionId: `older-session-${i}`,
        evidenceRef: `older-activity-${i}`,
        date: "2026-12-17",
        actual: undefined,
        record:
          i === 0 ? { ...f.moduleRecord, next: "Earlier work." } : undefined,
      });
      assert.equal(historical.outcome, "applied", JSON.stringify(historical));
    }
    await f.moduleWrite(
      "70 Learning/20 Tutorials/records/0001-legacy.md",
      "---\ndate: '2026-12-25'\n---\n## Next\nLegacy tutorial.\n",
    );
    const next = await inspect();
    assert.equal(
      next.recent?.some(({ record }) => record?.path === verified.path),
      false,
    );
    assert.deepEqual(next.latestRecord, {
      ...verified,
      date: f.moduleIntent.date,
      next: f.moduleRecord.next,
    });
    assert.deepEqual(
      (await inspect("fresh-thread")).latestRecord,
      next.latestRecord,
    );

    await f.moduleWrite(
      verified.path,
      original.replace("2026-12-26", "2026-12-14"),
    );
    const drift = await inspect();
    assert.equal(drift.latestRecord, undefined);
    assert(
      drift.observations?.some(({ code }) => code === "prior-record-drift"),
    );

    await unlink(join(f.moduleRoot, verified.path));
    const missing = await inspect("fresh-thread");
    assert.equal(missing.latestRecord, undefined);
    assert(
      missing.observations?.some(
        ({ code }) => code === "prior-record-unavailable",
      ),
    );

    await f.moduleWrite(verified.path, original);
    assert.deepEqual((await inspect()).latestRecord, next.latestRecord);
  });

  test("same-day study follows the verified chain and holds conflicting branches", async (t) => {
    const f = await fixture(t, false);
    const inspect = () =>
      f.run({
        action: "inspect",
        target: moduleTarget,
        recentOffset: 32,
        recordCursor: { area: "10 Lectures", target: f.moduleIntent.title },
      });
    const publish = async (sessionId: string, priorRecordSha256?: string) => {
      const result = await f.run({
        ...f.moduleIntent,
        sessionId,
        evidenceRef: sessionId,
        actual: undefined,
        record: { ...f.moduleRecord, next: sessionId, priorRecordSha256 },
      });
      assert.equal(result.outcome, "applied");
      assert(result.receipt?.record);
      return result.receipt.record;
    };
    const first = await publish("first");
    const second = await publish("second", first.sha256);
    const third = await publish("third", second.sha256);
    assert.deepEqual(await publish("third", second.sha256), third);
    const after = await inspect();
    assert.equal(after.recent?.length, 0);
    assert.equal(after.latestRecord?.sha256, third.sha256);
    assert.equal(after.effort?.unknownCount, 3);

    const original = await readFile(join(f.moduleRoot, first.path), "utf8");
    await f.moduleWrite(first.path, `${original}\n`);
    const drift = await inspect();
    assert.equal(drift.latestRecord, undefined);
    assert(
      drift.observations?.some(({ code }) => code === "prior-record-drift"),
    );
    await f.moduleWrite(first.path, original);
    assert.equal((await inspect()).latestRecord?.next, "third");
    await publish("parallel", first.sha256);
    const branch = await inspect();
    assert.equal(branch.latestRecord, undefined);
    assert(
      branch.observations?.some(
        ({ code }) => code === "prior-record-ambiguous",
      ),
    );
  });

  test("a study link cannot order different work, unrelated records or overlapping spells", async (t) => {
    for (const kind of [
      "different target",
      "no link",
      "overlap",
      "split overlap",
    ]) {
      const f = await fixture(t, false);
      const publish = async (
        sessionId: string,
        title: string,
        priorRecordSha256?: string,
        spells?: [string, string][],
      ) => {
        const result = await f.run({
          ...f.moduleIntent,
          sessionId,
          title,
          evidenceRef: sessionId,
          actual: spells && {
            kind: "measured",
            intervals: spells.map(([start, end]) => ({
              ...localMorning(f.moduleIntent.date, start, end),
              evidence: { source: "observed", ref: sessionId },
            })),
          },
          record: { ...f.moduleRecord, priorRecordSha256 },
        });
        assert.equal(result.outcome, "applied");
        assert(result.receipt?.record);
        return result.receipt.record.sha256;
      };
      const timed = kind === "overlap" || kind === "split overlap";
      let prior = await publish(
        "first",
        "Topic",
        undefined,
        timed ? [["09:00", "09:30"]] : undefined,
      );
      if (kind === "split overlap")
        prior = await publish("untimed", "Topic", prior);
      const spells: [string, string][] = [["09:10", "09:20"]];
      if (kind === "split overlap") spells.push(["10:00", "10:30"]);
      await publish(
        "last",
        kind === "different target" ? "Other topic" : "Topic",
        kind === "no link" ? undefined : prior,
        timed ? spells : undefined,
      );
      const report = await f.run({ action: "inspect", target: moduleTarget });
      assert.equal(report.latestRecord, undefined, kind);
      assert(
        report.observations?.some(
          ({ code }) => code === "prior-record-ambiguous",
        ),
        kind,
      );
    }
  });

  test("configured inspect leaves same-day records with no observed order unresolved", async (t) => {
    const f = await fixture(t, false);
    const inspect = () => f.run({ action: "inspect", target: moduleTarget });
    for (const [path, next] of [
      [`${moduleArea}/records/0008-lecture.md`, "Continue the lecture."],
      [
        "70 Learning/20 Tutorials/records/0001-tutorial.md",
        "Continue the tutorial.",
      ],
    ] as const) {
      await f.moduleWrite(
        path,
        `---\ndate: 2026-12-26\n---\n## Next\n${next}\n`,
      );
    }
    const report = await inspect();
    assert.equal(report.latestRecord, undefined);
    assert(
      report.observations?.some(
        ({ code }) => code === "prior-record-ambiguous",
      ),
    );
  });

  test("configured inspect resolves a reused filename by original record bytes without chaining", async (t) => {
    const f = await fixture(t, false);
    const code = moduleTarget.module;
    const file = (year: number) =>
      `30 Assessments/40 Finals/${code}_Final_${year}_Questions.pdf`;
    for (const year of [2023, 2024, 2025])
      await f.moduleWrite(file(year), String(year));
    await f.moduleWrite(moduleControlPaths.sourceMap, {
      units: [],
      finals: [2023, 2024, 2025].map((year) => ({
        questions: file(year),
        academic_year: `${year}-${year + 1}`,
        semester: 1,
      })),
    });
    const home = "70 Learning/40 Past Papers/records";
    const raw = (name: string) =>
      `---\ndate: 2026-11-26\nkind: session\nstatus: complete\nmode: final-review\nstudy_evidence: reviewed\ntarget: ${code} 2025 Final\ntask_id: ${name}\nsources:\n  - file: ${file(2025)}\n---\n`;
    const prior = "0001-earlier.md";
    const later = "0002-later.md";
    await f.moduleWrite(`${home}/${prior}`, raw("earlier"));
    await f.moduleWrite(`${home}/${later}`, raw("later"));
    const entry = {
      record: prior,
      sha256: sha256(raw("earlier")),
      moves: [{ from: file(2025), to: file(2024) }],
    };
    const write = (rows: unknown[]) =>
      f.moduleWrite(`${home}/file-renames.json`, { version: 1, records: rows });
    await write([entry]);
    const inspect = () =>
      f.run({
        action: "inspect",
        target: moduleTarget,
        recordCursor: { area: "40 Past Papers", target: file(2024) },
      });
    const selected = (await inspect()).latestRecord;
    assert.equal(selected?.path, `${home}/${prior}`);
    assert.equal(selected?.sha256, entry.sha256);
    assert.deepEqual(selected?.fileMoves, entry.moves);
    const papers = await readFinalPapers(f.moduleRoot, code);
    const tasks = async (year: number) =>
      (await readFinalStudyRecords(f.moduleRoot, file(year), papers)).map(
        (row) => row.taskId,
      );
    assert.deepEqual(await tasks(2024), ["earlier"]);
    assert.deepEqual(await tasks(2025), ["later"]);
    assert.equal(
      await readFile(join(f.moduleRoot, home, prior), "utf8"),
      raw("earlier"),
    );
    const alternate = file(2025).replace("_Questions", "_XX4321_Questions");
    const legacy = raw("earlier").replace(
      "\n---\n",
      "\n  - file: " + alternate + "\n---\n",
    );
    await f.moduleWrite(`${home}/${prior}`, legacy);
    await write([{ ...entry, sha256: sha256(legacy) }]);
    const other = papers.find((p) => p.questions === file(2025));
    assert(other);
    const mixed = [
      ...papers,
      { ...other, questions: alternate, codes: [code, "XX4321"] },
    ];
    await assert.rejects(
      readFinalStudyRecords(f.moduleRoot, file(2024), mixed),
      /file-renames/u,
    );
    await f.moduleWrite(`${home}/${prior}`, raw("earlier"));
    const copy = "0001-earlier (1).md";
    const replica = { ...entry, record: copy };
    await f.moduleWrite(`${home}/${copy}`, raw("earlier"));
    await write([replica]);
    await assert.rejects(tasks(2025), /file-renames/u);
    await write([entry, replica]);
    assert.deepEqual(await tasks(2024), ["earlier"]);
    assert.equal((await inspect()).latestRecord?.path, `${home}/${prior}`);
    for (const invalid of [
      [entry, entry],
      [{ ...entry, sha256: sha256(raw("later")) }],
      [{ ...entry, record: "0003-missing.md" }],
      [
        {
          ...entry,
          moves: [
            {
              from: file(2025).replace("_Questions", "_Mock_Questions"),
              to: file(2024),
            },
          ],
        },
      ],
      [{ ...entry, moves: [{ from: file(2025), to: file(2023) }] }],
      [{ ...entry, moves: [{ from: "Missing.pdf", to: "Other.pdf" }] }],
    ]) {
      await write(invalid);
      await assert.rejects(tasks(2024), /file-renames/u);
    }
  });

  test("configured inspect resolves legacy number collisions by exact paper scope", async (t) => {
    const f = await fixture(t, false);
    const area = "70 Learning/40 Past Papers";
    const path = (name: string) => `${area}/records/${name}.md`;
    const code = moduleTarget.module;
    const paper = (name: string) =>
      `30 Assessments/40 Finals/${code}_Final_${name === "Alpha" ? "2026" : "2024-2025"}_Questions.pdf`;
    const body = (name: string, day: string, next: string, supersedes = "") =>
      `---\ndate: 2026-12-${day}\ntarget: ${name === "Alpha" ? `AY25-26 ${code} Final` : `${code} 24/25 Final`}\nmode: final-review\nsources:\n  - file: ${paper(name === "Alpha" ? "Beta" : "Alpha")}\n  - file: ${paper(name)}\n${supersedes}---\n## Next\n${next}\n`;
    await f.moduleWrite(paper("Alpha"), "Synthetic legacy questions");
    await f.moduleWrite(paper("Beta"), "Synthetic canonical questions");
    await f.moduleWrite(moduleControlPaths.sourceMap, {
      units: [],
      finals: [{ questions: paper("Alpha"), academic_year: "2025-2026" }],
    });
    const inspectRequest = (target: string) => ({
      action: "inspect",
      target: moduleTarget,
      recordCursor: { area: "40 Past Papers", target },
    });
    const inspect = (name: string) => f.run(inspectRequest(paper(name)));
    const alpha = body("Alpha", "26", "Alpha original.", "task_id: alpha\n");
    await f.moduleWrite(path("0012-z-alpha (1)"), alpha);
    await f.moduleWrite(path("0012-z-alpha"), alpha);
    const requestPath = join(dirname(f.configPath), "paper-scope.json");
    await writeFile(
      requestPath,
      JSON.stringify(inspectRequest(`${code} 25/26 Final`)),
    );
    const fromCli = JSON.parse(
      execFileSync(
        process.execPath,
        [
          fileURLToPath(new URL("../../src/cli.js", import.meta.url)),
          "finish",
          "--config",
          f.configPath,
          "--request",
          requestPath,
          "--json",
        ],
        { encoding: "utf8", timeout: 4_000 },
      ),
    );
    assert.deepEqual(fromCli.latestRecord, {
      path: path("0012-z-alpha"),
      sha256: sha256(alpha),
      date: "2026-12-26",
      next: "Alpha original.",
    });
    const supplement = path("0015-alpha-evidence");
    const evidence = {
      schema: 1,
      key: sha256("key"),
      evidence_sha256: sha256("evidence"),
    };
    await f.moduleWrite(
      supplement,
      body(
        "Alpha",
        "26",
        "Retrospective evidence.",
        "task_id: alpha\nhistorical_append: " + JSON.stringify(evidence) + "\n",
      ),
    );
    assert.deepEqual(
      (await inspect("Alpha")).latestRecord,
      fromCli.latestRecord,
    );
    await f.moduleWrite(
      supplement,
      body(
        "Alpha",
        "26",
        "Independent attempt.",
        "task_id: alpha\nhistorical_append: " + JSON.stringify(evidence) + "\n",
      ).replace("final-review", "final-attempt"),
    );
    assert.equal((await inspect("Alpha")).latestRecord, undefined);
    const script = (name: string, extra: string) =>
      body("Beta", "26", name, extra)
        .replace("final-review", "final-attempt")
        .replace(
          "sources:\n",
          "sources:\n  - file: " + name + "_Attempt.pdf\n",
        );
    const firstScript = path("0016-beta-work");
    await f.moduleWrite(firstScript, script("first", ""));
    const appendix = (name: string) =>
      script(name, "historical_append: " + JSON.stringify(evidence) + "\n");
    await f.moduleWrite(supplement, appendix("second"));
    assert.equal((await inspect("Beta")).latestRecord, undefined);
    await f.moduleWrite(supplement, appendix("first"));
    assert.equal((await inspect("Beta")).latestRecord?.path, firstScript);
    await f.moduleWrite(firstScript, body("Beta", "20", "Earlier work."));
    await f.moduleWrite(supplement, body("Alpha", "26", "Separate work."));
    assert.equal((await inspect("Alpha")).latestRecord, undefined);
    await f.moduleWrite(supplement, body("Alpha", "21", "Earlier work."));
    const correction = path("0013-alpha-correction");
    await f.moduleWrite(
      correction,
      '---\ndate: 2026-12-25\nsupersedes: "0012"\n---\n## Next\nUnbound correction.\n',
    );
    const unbound = await inspect("Alpha");
    assert.equal(unbound.latestRecord, undefined);
    assert(
      unbound.observations?.some(
        ({ code }) => code === "prior-record-ambiguous",
      ),
    );
    await f.moduleWrite(path("012-beta"), body("Beta", "26", "Beta original."));
    await f.moduleWrite(
      correction,
      body("Alpha", "25", "Alpha correction.", 'supersedes: "0012"\n'),
    );
    assert.equal(
      (await inspect("Alpha")).latestRecord?.next,
      "Alpha correction.",
    );
    assert.equal((await inspect("Beta")).latestRecord?.next, "Beta original.");

    await f.moduleWrite(
      path("0012-alpha-other"),
      body("Alpha", "24", "Separate Alpha."),
    );
    const conflict = await inspect("Alpha");
    assert.equal(conflict.latestRecord, undefined);
    assert(
      conflict.observations?.some(
        ({ code }) => code === "prior-record-ambiguous",
      ),
    );
    assert.equal((await inspect("Beta")).latestRecord?.next, "Beta original.");
  });

  test("configured inspect and replay preserve legacy collisions around a new publication", async (t) => {
    const f = await fixture(t, false);
    const home = `${moduleArea}/records`;
    const before = [
      [
        `${home}/0020-topic.md`,
        "---\ndate: 2026-12-23\ntarget: Prior topic\n---\n",
      ],
      [
        `${home}/0020-topic (1).md`,
        "---\ndate: 2026-12-23\ntarget: Prior topic\n---\n",
      ],
      [
        `${home}/20-other.md`,
        "---\ndate: 2026-12-24\ntarget: Another topic\n---\n",
      ],
    ] as const;
    for (const [path, bytes] of before) await f.moduleWrite(path, bytes);
    const requestPath = join(dirname(f.configPath), "request.json");
    const cli = async (request: unknown): ReturnType<typeof f.run> => {
      await writeFile(requestPath, JSON.stringify(request));
      return JSON.parse(
        execFileSync(
          process.execPath,
          [
            fileURLToPath(new URL("../../src/cli.js", import.meta.url)),
            "finish",
            "--config",
            f.configPath,
            "--request",
            requestPath,
            "--json",
          ],
          { encoding: "utf8", timeout: 4_000 },
        ),
      );
    };
    const applied = await cli(f.moduleIntent);
    assert.equal(applied.outcome, "applied", JSON.stringify(applied));
    const published = applied.receipt?.record;
    assert(published?.path.startsWith(`${home}/0021-`));
    const examined = await cli({
      action: "inspect",
      target: moduleTarget,
      recordCursor: { area: "10 Lectures", target: "01 Sets" },
    });
    assert.deepEqual(examined.latestRecord, {
      ...published,
      date: f.moduleIntent.date,
      next: f.moduleRecord.next,
    });
    assert.deepEqual((await cli(f.moduleIntent)).receipt?.record, published);
    for (const [path, bytes] of before)
      assert.equal(await readFile(join(f.moduleRoot, path), "utf8"), bytes);
  });

  test("configured inspect follows the final measured spell and exact work cursor", async (t) => {
    const f = await fixture(t, false);
    const run = (
      sessionId: string,
      title: string,
      spells: [string, string][],
    ) =>
      f.run({
        ...f.moduleIntent,
        sessionId,
        title,
        evidenceRef: sessionId,
        record: {
          ...f.moduleRecord,
          scope: { area: "10 Lectures", units: ["01 Sets"], target: title },
          next: `Continue ${title}.`,
        },
        actual: {
          kind: "measured",
          intervals: spells.map(([start, end]) => ({
            ...localMorning(f.moduleIntent.date, start, end),
            evidence: { source: "observed", ref: sessionId },
          })),
        },
      });
    const split = await run("split", "First topic", [
      ["09:00", "09:25"],
      ["15:00", "15:30"],
    ]);
    const gap = await run("gap", "Second topic", [["11:00", "11:25"]]);
    assert.equal(split.outcome, "applied", JSON.stringify(split));
    assert.equal(gap.outcome, "applied", JSON.stringify(gap));
    const inspect = {
      action: "inspect" as const,
      target: moduleTarget,
    };
    assert.equal(
      (await f.run(inspect)).latestRecord?.next,
      "Continue First topic.",
    );
    const cursor = {
      ...inspect,
      sessionId: "gap",
      recordCursor: { area: "10 Lectures" as const, target: "Second topic" },
    };
    assert.equal(
      (await f.run(cursor)).latestRecord?.next,
      "Continue Second topic.",
    );

    const manual = `${moduleArea}/records/10-owner-correction.md`;
    const before = gap.receipt?.record?.path.split("/").at(-1)?.split("-")[0];
    assert(before);
    await f.moduleWrite(
      manual,
      `---\ndate: 2026-12-26\ntarget: Second topic\nsupersedes: "${before}"\n---\n## Next\nUse owner correction.\n`,
    );
    const corrected = await f.run(cursor);
    assert.equal(corrected.latestRecord?.path, manual);
    assert(
      corrected.observations?.some(
        ({ code }) => code === "prior-record-legacy",
      ),
    );
    assert.equal(
      (await f.run({ ...cursor, sessionId: "split" })).latestRecord,
      undefined,
    );
    assert.match(
      await readFile(
        join(f.moduleRoot, gap.receipt?.record?.path ?? ""),
        "utf8",
      ),
      /Continue Second topic/u,
    );
  });

  test("configured inspect scopes legacy records to the selected past offering", async (t) => {
    const f = await fixture(t, false);
    const target = { module: "MH1100", semester: "Y1S2" };
    const root = join(f.config.driveMount, "Past Semester", target.module);
    await writeFile(
      f.configPath,
      JSON.stringify({
        ...f.config,
        semesters: {
          ...f.config.semesters,
          [target.semester]: {
            root: "Past Semester",
            status: "past",
            modules: [target.module],
          },
        },
      }),
    );
    await mkdir(join(root, dirname(definitionPath)), { recursive: true });
    await writeFile(
      join(root, definitionPath),
      editModuleDefinition((d) => ({
        ...d,
        module: { ...d.module, code: target.module },
        offering: { academic_year: "2025-2026", semester: 2, status: "past" },
      })),
    );
    const records = join(root, moduleArea, "records");
    await mkdir(records, { recursive: true });
    await writeFile(
      join(records, "0001-original.md"),
      "---\ndate: 2026-03-05\n---\n## Next\nOriginal step.\n",
    );
    await writeFile(
      join(records, "0002-repair.md"),
      "---\ndate: '2026-03-05'\nsupersedes: '0001'\n---\n## Next\nRepaired step.\n",
    );
    await writeFile(
      join(records, "0003-backfill.md"),
      "---\ndate: 2026-03-01\n---\ndate: 2099-12-31\n## Next\nOlder step.\n",
    );
    const historical = await f.run({ action: "inspect", target });
    assert.equal(historical.outcome, "inspected", JSON.stringify(historical));
    assert.equal(historical.latestRecord?.next, "Repaired step.");
    assert(
      historical.observations?.some(
        ({ code }) => code === "prior-record-legacy",
      ),
    );
    assert.equal(
      (await f.run({ action: "inspect", target: moduleTarget })).latestRecord
        ?.next,
      "Read Definition 2.",
    );
  });

  test("unavailable source and stale Definition preserve independent progress without preparing a Task", async (t) => {
    const f = await fixture(t);
    await unlink(join(f.moduleRoot, source));
    const pending = await f.run(f.moduleIntent);
    assert.equal(pending.outcome, "pending");
    assert.equal(pending.receipt?.phase, "prepared");
    assert.equal(pending.receipt?.taskOperationId, undefined);
    assert.equal(f.provider.requests.length, 0);
    await f.moduleWrite(source, sourceText);
    await f.moduleWrite(definitionPath, `${f.definition}\n`);
    assert.equal((await f.resume()).issue?.code, "definition-changed");
    assert.equal(f.provider.requests.length, 0);
    await f.moduleWrite(definitionPath, f.definition);
    assert.equal((await f.resume()).issue?.code, "native-clock-pending");
    assert.equal(f.provider.writes().length, 1);
  });

  test("prepared invalid evidence can be corrected without replacing publication or repeating a Task effect", async (t) => {
    const f = await fixture(t);
    const badRecord = {
      ...f.moduleRecord,
      sources: f.moduleRecord.sources.map((item) => ({
        ...item,
        sha256: "0".repeat(64),
      })),
    };
    const bad = await f.run({ ...f.moduleIntent, record: badRecord });
    assert.equal(bad.issue?.code, "record-evidence-changed");
    assert.equal(bad.receipt?.phase, "prepared");
    assert.equal((await f.resume()).issue?.code, "record-evidence-changed");
    assert.equal(f.provider.writes().length, 0);
    const correct = { ...f.moduleIntent, supersedes: bad.receipt?.digest };
    const settled = await f.run(correct);
    assert(settled.receipt?.record);
    const published = settled.receipt.record;
    assert.equal(settled.receipt.revision, 2);
    assert.equal(
      (await f.run(correct)).receipt?.digest,
      settled.receipt.digest,
    );
    assert.equal(f.provider.writes().length, 1);

    const amend = {
      ...correct,
      supersedes: settled.receipt.digest,
      record: { ...badRecord, next: "Check the second argument." },
    };
    const blocked = await f.run(amend);
    assert.equal(blocked.receipt?.phase, "prepared");
    const repaired = await f.run({
      ...amend,
      supersedes: blocked.receipt?.digest,
      record: { ...f.moduleRecord, next: amend.record.next },
    });
    assert(repaired.receipt?.record);
    assert.equal(repaired.receipt.revision, 4);
    assert.equal(f.provider.writes().length, 1);
    assert.equal(
      sha256(await readFile(join(f.moduleRoot, published.path), "utf8")),
      published.sha256,
    );
    const revised = await readFile(
      join(f.moduleRoot, repaired.receipt.record.path),
      "utf8",
    );
    assert.match(revised, /supersedes: ["']0008["']/u);
  });

  test("prepared record with an allocation requires identical replay", async (t) => {
    const f = await fixture(t);
    await unlink(join(f.moduleRoot, source));
    const pending = await f.run(f.moduleIntent);
    assert.equal(pending.receipt?.phase, "prepared");
    assert(pending.receipt);
    const { database } = await openRecordState(f.moduleRoot, f.stateRoot);
    try {
      database
        .prepare(
          "INSERT INTO publications (root, digest, area, sequence, path, sha256) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(
          f.moduleRoot,
          pending.receipt.digest,
          moduleArea,
          8,
          `${moduleArea}/records/0008-01-sets.md`,
          "0".repeat(64),
        );
    } finally {
      database.close();
    }
    const denied = await f.run({
      ...f.moduleIntent,
      supersedes: pending.receipt.digest,
      record: { ...f.moduleRecord, next: "Check the second argument." },
    });
    assert.equal(denied.issue?.code, "finish-intent-conflict");
    assert.equal(denied.receipt?.digest, pending.receipt.digest);
    assert.equal(f.provider.writes().length, 0);
  });

  test("the documented plan closes on one stable activity and Task", async (t) => {
    const f = await fixture(t);
    const docs = await readFile("skills/finish/references/planning.md", "utf8");
    const requests = [...docs.matchAll(/```json\n([\s\S]+?)\n```/gu)].map(
      ([, example]) => parseFinishRequest(JSON.parse(example ?? "")),
    );
    const plan = requests.find(({ action }) => action === "plan");
    const commit = requests.find(
      (request) => request.action === "commit" && "module" in request.target,
    );
    assert(plan?.action === "plan" && plan.task?.name === "create");
    assert(commit?.action === "commit" && commit.record);
    const { target, definitionSha256 } = f.moduleIntent;
    const planned = await f.run({
      ...plan,
      target,
      definitionSha256,
      task: { ...plan.task, listId },
    });
    const boundId = planned.receipt?.taskLink?.taskId;
    assert(planned.receipt && boundId, JSON.stringify(planned));
    const artifacts = await Promise.all(
      commit.record.artifacts.map(async (artifact) => {
        const content = artifact.inspected ? "%PDF-1.4\n" : "Notes source.\n";
        await f.moduleWrite(artifact.path, content);
        return { ...artifact, sha256: sha256(content) };
      }),
    );
    const request = {
      ...commit,
      target,
      definitionSha256,
      supersedes: planned.receipt.digest,
      task: { name: "complete", listId, taskId: boundId },
      record: { ...commit.record, sources: f.moduleRecord.sources, artifacts },
    };
    const closed = await f.run(request);
    assert(closed.receipt?.record, JSON.stringify(closed));
    assert.deepEqual(closed.receipt.plan, planned.receipt.plan);
    assert.equal(closed.receipt.taskLink?.taskId, boundId);
    assert.equal((await f.run(request)).receipt?.digest, closed.receipt.digest);
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST", "PATCH"],
    );
  });

  test("one scoped Owner turn settles several activities and retries preserve them", async (t) => {
    const f = await fixture(t);
    const ownerTurn = "shared-owner-turn";
    const wrap = {
      ...f.moduleIntent,
      sessionId: "same-wrap-up",
      task: undefined,

      actual: {
        kind: "reported",
        date: f.moduleIntent.date,
        timezone: "Asia/Singapore",
        minutes: 25,
        overlap: "disjoint",
        ownerTurn,
      },
    };
    for (const activityId of ["reading", "proof", "exercises", "feedback"]) {
      const request = {
        ...wrap,
        activityId,
        record: { ...f.moduleRecord, covered: `Covered ${activityId}.` },
        evidenceRef: `module:same-wrap-up:${activityId}:${ownerTurn}`,
      };
      const committed = await f.run(request);
      assert.equal(committed.outcome, "applied", JSON.stringify(committed));
      assert.equal(
        (await f.run(request)).receipt?.digest,
        committed.receipt?.digest,
      );
    }
    const inspected = await f.run({
      action: "inspect",
      target: moduleTarget,
      sessionId: wrap.sessionId,
    });
    assert.equal(inspected.effort?.reportedMinutes, 100);
    assert.equal(inspected.page?.recentCount, 4);
  });

  test("configured Finish keeps the bound Task and native timing after the owner renames its list", async (t) => {
    const f = await fixture(t);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const intent: FinishIntent = {
      ...f.moduleIntent,
      actual: {
        kind: "measured",
        intervals: [
          { ...interval, evidence: { source: "timer", ref: "fixture timer" } },
        ],
      },
    };
    f.provider.titles[0] = { id: listId, title: "Retitled list" };
    f.provider.titles.push({ id: "other-list", title: "MH2100" });
    const pending = await f.run(intent);
    assert.equal(pending.issue?.code, "native-clock-pending");
    assert(pending.receipt);
    const clock = nativeRequest(intent, pending.receipt.digest, interval);
    const ready = await f.run({ ...clock, stage: "prepare", before: null });
    const binding = ready.clock?.slots[0]?.binding;
    assert(binding, JSON.stringify(ready));
    const providerTask = f.provider.tasks[0];
    assert(providerTask);
    providerTask.due = "2026-12-26T00:00:00.000Z";
    await mirrorModuleProvider(f);
    const witnessed = await f.run({
      ...clock,
      stage: "witness",
      binding,
      observedAt: new Date().toISOString(),
    });
    assert.equal(witnessed.outcome, "applied", JSON.stringify(witnessed));
    assert.equal(witnessed.task?.completedAt, completedAt);
    assert.equal((await f.resume(intent)).clock?.state, "witnessed");
    const observed = await f.run({ action: "inspect", target: moduleTarget });
    assert.equal(observed.tasks?.title, "Retitled list");
    assert.equal(observed.tasks?.listId, listId);
    assert.equal(observed.tasks?.freshness, "fresh");
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["PATCH"],
    );
  });

  test("configured Tasks refuse stale notes, mismatched list ID and changed prepared snapshot", async (t) => {
    const f = await fixture(t);
    f.provider.titles[0] = { id: "different-list", title: "MH2100" };
    const moved = await f.run(f.moduleIntent);
    assert.equal(moved.issue?.code, "task-list-mismatch");
    assert.equal(moved.receipt?.phase, "recorded");
    f.provider.titles[0] = { id: listId, title: "MH2100" };
    f.provider.tasks[0] = { ...originalTask, notes: "New provider notes" };
    assert.equal((await f.resume()).issue?.code, "stale-task-register");
    f.provider.tasks[0] = structuredClone(originalTask);
    const preflight = f.provider.listCount + 1;
    f.provider.afterList = async (count) => {
      if (count === preflight)
        f.provider.tasks[0] = {
          ...originalTask,
          etag: "edited-after-admission",
        };
    };
    const stale = await f.resume();
    assert.equal(stale.issue?.code, "stale-snapshot");
    assert.equal(stale.receipt?.phase, "planned");
    assert.equal(
      (await f.resume()).receipt?.taskOperationId,
      stale.receipt?.taskOperationId,
    );
    assert.equal(f.provider.writes().length, 0);
    assert(stale.receipt?.digest);
    const refreshed = await f.run({
      ...f.moduleIntent,
      supersedes: stale.receipt.digest,
      evidenceRef: "reviewed snapshot correction",
    });
    assert.equal(refreshed.receipt?.revision, 2);
    assert.equal(refreshed.issue?.code, "native-clock-pending");
    assert.notEqual(
      refreshed.receipt?.taskOperationId,
      stale.receipt.taskOperationId,
    );
    assert.equal(
      (await f.resume()).receipt?.taskOperationId,
      refreshed.receipt?.taskOperationId,
    );
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["PATCH"],
    );
  });

  test("an unacknowledged create retains the immutable plan and never sends a second POST", async (t) => {
    const f = await fixture(t);
    const intent = {
      ...f.moduleIntent,
      action: "plan",
      record: undefined,
      actual: undefined,
      plan: {
        kind: "intervals",
        intervals: [localMorning("2026-12-28", "09:00", "09:45")],
      },

      task: {
        name: "create",
        listId,
        sourceOccurrenceId: "sets-next",
        title: "Sets follow-up",
        doDate: "2026-12-28",
      },
    };
    f.provider.afterPost = () => {
      throw new Error("Response lost after creation.");
    };
    const uncertain = await f.run(intent);
    assert.equal(uncertain.issue?.code, "provider-outcome-unknown");
    const repeated = await f.resume();
    assert.equal(repeated.issue?.code, "unknown-create-outcome");
    assert.equal(
      uncertain.receipt?.taskOperationId,
      repeated.receipt?.taskOperationId,
    );
    assert.deepEqual(
      f.provider.writes().map(({ method, data }) => ({ method, data })),
      [
        {
          method: "POST",
          data: { title: "Sets follow-up", due: "2026-12-28T00:00:00.000Z" },
        },
      ],
    );
    assert(uncertain.receipt);
    const unchanged = await f.run({
      ...intent,
      supersedes: uncertain.receipt.digest,
      evidenceRef: "unsafe second create",
    });
    assert.equal(unchanged.issue?.code, "finish-intent-conflict");
    const resume = {
      action: "resume",
      target: intent.target,
      sessionId: intent.sessionId,
      activityId: intent.activityId,
    };
    const recover = {
      digest: uncertain.receipt.digest,
      ownerRef: "exact owner readback",
    };
    const wrong = await f.run({
      ...resume,
      reconcileCreate: { ...recover, taskId },
    });
    assert.equal(wrong.issue?.code, "create-reconciliation-preimage-conflict");
    const confirmed = await f.run({
      ...resume,
      reconcileCreate: { ...recover, taskId: "created-task" },
    });
    assert.equal(confirmed.issue?.code, "native-clock-pending");
    assert.equal(confirmed.task?.taskId, "created-task");
    assert(confirmed.receipt);
    assert.equal(
      confirmed.receipt?.taskOperationId,
      uncertain.receipt.taskOperationId,
    );
    assert.equal((await f.resume()).task?.taskId, "created-task");
    assert.equal(f.provider.writes().length, 1);

    const task = f.provider.tasks.find(({ id }) => id === "created-task");
    assert(task);
    task.title = "Manual repurpose";
    await mirrorModuleProvider(f);
    const interval = localMorning("2026-12-28", "09:00", "09:45");
    const edited = await f.run({
      ...nativeRequest(
        intent as FinishIntent,
        confirmed.receipt.digest,
        interval,
        "created-task",
      ),
      stage: "prepare",
      before: null,
    });
    assert.equal(edited.issue?.code, "task-effect-drift");
    assert.equal(f.provider.writes().length, 1);
  });

  test("configured Research closes under the record owner and supports the same Task journal", async (t) => {
    const f = await fixture(t);
    const definition = JSON.stringify({
      contract_version: 4,
      project: {
        key: "synthetic",
        folder: "Example Project",
        title: "Example",
        status: "active",
      },
      profile: "generic",
      evidence: { identity: "owner-supplied", confirmation: "confirmed" },
    });
    await f.projectWrite(projectDefinition, definition);
    await f.projectWrite("00 Project Admin/30 Task Register.json", {
      list_id: listId,
      tasks: [],
    });
    const researchSource = `${projectWork}/Sources/Background.md`;
    await f.projectWrite("00 Project Admin/20 Source Register.json", {
      sources: [
        {
          id: "background",
          title: "Background",
          authority: "primary",
          role: "core",
          storage: "meeting",
          locator: "https://example.org/source",
          local_file: researchSource,
          status: "reading",
          evidence: "Assigned background.",
        },
      ],
    });
    await f.projectWrite(researchMap, {
      threads: [
        {
          key: "sets",
          order: 1,
          title: "Sets",
          question: "closure",
          status: "open",
          progress: "Preserve progress.",
          sources: ["background"],
          meeting_work: [],
          promoted: { concepts: [], research_notes: [] },
        },
      ],
    });
    await f.projectWrite(`${projectWork}/Meeting.md`, "# Meeting\n");
    await f.projectWrite(researchSource, sourceText);
    await mkdir(join(f.projectRoot, projectWork, "10 Learning", "01 Closure"), {
      recursive: true,
    });
    await mkdir(join(f.projectRoot, projectWork, "10 Learning", "records"));
    f.provider.titles = [{ id: listId, title: "Example Project" }];
    f.provider.tasks = [];
    const intent = {
      ...f.moduleIntent,
      target: researchTarget,
      definitionSha256: sha256(definition),
      kind: "research-learning",
      record: {
        scope: {
          area: "10 Learning",
          meeting,
          unit: "01 Closure",
          thread: "sets",
          basis: "source",
        },
        status: "complete",
        covered: "Read and checked closure.",
        next: "Compare the next case.",
        sources: [
          {
            file: researchSource,
            sourceId: "background",
            sha256: sha256(sourceText),
            locator: "Definition 1",
          },
        ],
        artifacts: [],
        outstanding: [],
      },
      task: {
        name: "create",
        listId,
        title: "Compare the next case",
        sourceOccurrenceId: "closure-next",
        doDate: "2026-12-27",
      },
    };
    const settled = await f.run(intent);
    assert.equal(
      settled.issue?.code,
      "native-clock-pending",
      JSON.stringify(settled),
    );
    assert.equal(settled.task?.doDate, "2026-12-27");
    assert.equal(
      settled.receipt?.plan?.kind === "minutes" && settled.receipt.plan.date,
      "2026-12-27",
    );
    assert.equal(f.provider.writes().length, 1);
    assert(settled.receipt?.record);
    const map = await readFile(join(f.projectRoot, researchMap), "utf8");
    assert(map.includes(settled.receipt.record.path));
    assert.deepEqual(
      await readdir(join(f.projectRoot, projectWork, "10 Learning", "records")),
      ["0001-01-sets.md"],
    );
    const prior = "20 Supervisor Meetings/2026-12-24 Later";
    for (const [area, number, marker] of [
      ["10 Learning", "0001", "null"],
      ["10 Learning", "0002", ""],
      ["20 Exercises", "0001", "none"],
    ]) {
      await f.projectWrite(
        `${prior}/${area}/records/${number}-earlier.md`,
        `---\ndate: 2026-12-24\nsupersedes: ${marker}\n---\n## Next\nEarlier work.\n`,
      );
    }
    const next = await f.run({
      action: "inspect",
      target: researchTarget,
      taskId: "created-task",
    });
    assert.equal(
      next.latestRecord?.next,
      "Compare the next case.",
      JSON.stringify(next.observations),
    );
    assert.equal(next.tasks?.freshness, "fresh");
    assert.equal(next.tasks?.entries[0]?.taskId, "created-task");
    assert.equal(
      (
        await f.run({
          action: "resume",
          target: researchTarget,
          sessionId: intent.sessionId,
          activityId: intent.activityId,
        })
      ).issue?.code,
      "native-clock-pending",
    );
    await f.projectWrite(
      `${prior}/20 Exercises/records/0002-uncertain.md`,
      "---\ndate: 2026-12-24\nsupersedes: [0001, null]\n---\n",
    );
    const blocked = await f.run({ action: "inspect", target: researchTarget });
    assert.equal(blocked.latestRecord, undefined);
    assert(
      blocked.observations?.some(
        ({ code }) => code === "prior-record-unavailable",
      ),
    );
    assert.equal(f.provider.writes().length, 1);
  });

  test("unconfigured Tasks do not block a record", async (t) => {
    const f = await fixture(t, false);
    const result = await f.run(f.moduleIntent);
    assert.equal(result.outcome, "applied", JSON.stringify(result));
    const inspected = await f.run({ action: "inspect", target: moduleTarget });
    assert.equal(inspected.tasks?.freshness, "register-only");
    assert.equal(f.provider.requests.length, 0);
  });

  test("configured authority changes after the Task preimage are rejected before send", async (t) => {
    const f = await fixture(t);
    f.provider.afterList = async (count) => {
      if (count === 3) await f.moduleWrite(definitionPath, `${f.definition}\n`);
    };
    const outcome = await f.run(f.moduleIntent);
    assert.equal(
      outcome.issue?.code,
      "definition-changed",
      JSON.stringify(outcome),
    );
    assert.equal(outcome.receipt?.phase, "planned");
    assert.equal(f.provider.writes().length, 0);
  });

  test("already completed work and a tracked split preserve the provider completion and avoid a second plan", async (t) => {
    const f = await fixture(t);
    f.provider.tasks[0] = {
      ...originalTask,
      status: "completed",
      completed: completedAt,
      hidden: true,
    };
    const complete = await f.run(f.moduleIntent);
    assert.equal(
      complete.issue?.code,
      "native-clock-pending",
      JSON.stringify(complete),
    );
    const tracked = await f.run({
      ...f.moduleIntent,
      activityId: "independent-split",
      record: undefined,
      evidenceRef: "split-evidence",
      actual: { ...f.moduleIntent.actual, minutes: 15 },
      task: { name: "track", listId, taskId },
    });
    assert.equal(
      tracked.issue?.code,
      "native-clock-pending",
      JSON.stringify(tracked),
    );
    assert.equal(tracked.task?.completedAt, completedAt);
    assert.equal(tracked.effort?.reportedMinutes, 40);
    assert.equal(
      tracked.effort?.plannedMinutes,
      complete.effort?.plannedMinutes,
    );
    assert.equal(f.provider.writes().length, 0);
    const inspect = await f.run({
      action: "inspect",
      target: moduleTarget,
      recentOffset: 1,
      taskOffset: 1,
    });
    assert.equal(inspect.page?.recentCount, 2);
    assert.equal(inspect.recent?.length, 1);
    assert.equal(inspect.tasks?.count, 1);
    assert.equal(inspect.tasks?.entries.length, 0);
    assert.equal(JSON.stringify(inspect).includes("reported-1"), false);
  });

  async function mirrorModuleProvider(f: Awaited<ReturnType<typeof fixture>>) {
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: f.provider.tasks.map((task) => ({
        task_id: task.id,
        title: task.title,
        notes: task.notes,
        ...(task.due && { do_date: task.due.slice(0, 10) }),
        status: task.status === "completed" ? "completed" : "open",
      })),
    });
  }

  test("witnessed exact-plan replay requires full Task register freshness", async (t) => {
    const f = await fixture(t);
    const unrelated = { id: "another-task", title: "Another Task" };
    f.provider.tasks.push(unrelated);
    await mirrorModuleProvider(f);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const expectedSnapshot = taskExecutionSnapshot(f.provider.tasks);
    const listReads = () =>
      f.provider.requests.filter(({ url }) => url.endsWith("/tasks")).length;
    const apply = () =>
      applyConfiguredTaskMutation({
        configPath: f.configPath,
        plan: {
          schemaVersion: 1,
          operationId: "witnessed-exact-plan",
          target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
          listId,
          expectedSnapshot,
          operation: { name: "change", taskId, doDate: "2026-12-26" },
          policyVersion: "first-party-tasks-v1",
        },
        timing: { plan: { kind: "intervals", intervals: [interval] } },
        requesters: { read: f.provider, write: f.provider },
      });
    const pending = await apply();
    assert.equal(pending.code, "native-clock-pending", JSON.stringify(pending));
    const receipt = pending.timing?.receipt;
    assert(receipt);
    const coordinates = {
      action: "clock",
      target: moduleTarget,
      sessionId: receipt.sessionId,
      activityId: receipt.activityId,
      digest: receipt.digest,
      taskId,
      slot: 0,
      source: "computer-use",
      nonrecurring: true,
      observedAt: new Date().toISOString(),
      interval,
    };
    const prepared = await f.run({
      ...coordinates,
      stage: "prepare",
      before: null,
    });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding, JSON.stringify(prepared));
    const witnessed = await f.run({
      ...coordinates,
      stage: "witness",
      binding,
    });
    assert.equal(witnessed.outcome, "applied", JSON.stringify(witnessed));

    unrelated.title = "Owner edited another Task";
    const before = listReads();
    const drift = await apply();
    assert.equal(drift.outcome, "uncertain", JSON.stringify(drift));
    assert.equal(drift.code, "local-recording-unverified");
    assert.equal(drift.registerFresh, false);
    assert.equal(drift.timing?.clock?.state, "witnessed");
    assert.equal(drift.timing?.clock?.slots[0]?.binding, binding);
    assert.equal(drift.taskId, taskId);
    assert.equal(listReads() - before, 1);

    await mirrorModuleProvider(f);
    const current = await apply();
    assert.equal(current.outcome, "applied", JSON.stringify(current));
    assert.equal(current.registerFresh, true);
    assert.equal(current.timing?.clock?.slots[0]?.binding, binding);
    assert.equal(listReads() - before, 2);
    assert.deepEqual(f.provider.writes(), []);
  });

  test("native rebind preserves a completed Task after a manual notes edit", async (t) => {
    const f = await fixture(t);
    f.provider.tasks[0] = {
      ...originalTask,
      status: "completed",
      hidden: true,
      completed: completedAt,
    };
    await mirrorModuleProvider(f);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId } as const,
      actual: {
        kind: "measured",
        intervals: [
          { ...interval, evidence: { source: "timer", ref: "from timer" } },
        ],
      },
    };
    delete intent.record;
    const ready = await f.run(intent);
    assert(ready.receipt);
    const clock = nativeRequest(intent, ready.receipt.digest, interval);
    const prepared = await f.run({ ...clock, stage: "prepare", before: null });
    const previousBinding = prepared.clock?.slots[0]?.binding;
    assert(previousBinding);
    const providerTask = f.provider.tasks[0];
    assert(providerTask);
    providerTask.notes = "Owner changed only the notes.";
    await mirrorModuleProvider(f);
    assert.equal(
      (await f.run({ ...clock, stage: "witness", binding: previousBinding }))
        .issue?.code,
      "native-clock-mismatch",
    );
    const recovered = await f.run({
      ...clock,
      stage: "prepare",
      before: interval,
      observedAt: new Date().toISOString(),
    });
    const binding = recovered.clock?.slots[0]?.binding;
    assert(binding);
    assert.notEqual(binding, previousBinding);
    const witnessed = await f.run({
      ...clock,
      stage: "witness",
      binding,
      observedAt: new Date().toISOString(),
    });
    assert.equal(witnessed.outcome, "applied");
    assert.equal(witnessed.task?.completedAt, completedAt);
    assert.equal(providerTask.notes, "Owner changed only the notes.");
    assert.equal(f.provider.writes().length, 0);
  });

  test("witnessed native time requires fresh approval after a manual return to all-day", async (t) => {
    const f = await fixture(t);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      plan: { kind: "intervals", intervals: [interval] },
      task: { name: "track", listId, taskId },
    };
    delete plan.record;
    delete plan.actual;
    const result = await f.run(plan);
    assert(result.receipt);
    const clock = nativeRequest(plan, result.receipt.digest, interval);
    const prepare = { ...clock, stage: "prepare", before: null } as const;
    const binding = (await f.run(prepare)).clock?.slots[0]?.binding;
    assert(binding);
    assert.equal(
      (await f.run({ ...clock, stage: "witness", binding })).outcome,
      "applied",
    );
    const manual = { ...prepare, observedAt: new Date().toISOString() };
    const conflict = await f.run(manual);
    assert.equal(conflict.issue?.code, "native-clock-manual-edit");
    assert(conflict.issue.replacementObservation);
    const approved = await f.run({
      ...manual,
      replaceRef: "owner-confirmed-placement",
      replacementObservation: conflict.issue.replacementObservation,
    });
    assert.equal(approved.issue?.code, "native-clock-pending");
    const renewed = approved.clock?.slots[0];
    assert(renewed?.binding && renewed.binding !== binding);
    assert.equal(renewed.witnessedAt, undefined);
    assert.deepEqual(renewed.historicalWitnesses, [clock.observedAt]);
    assert.equal(
      (await f.run({ ...clock, stage: "witness", binding })).issue?.code,
      "native-clock-mismatch",
    );
    assert.equal(
      (
        await f.run({
          ...clock,
          stage: "witness",
          binding: renewed.binding,
          observedAt: new Date().toISOString(),
        })
      ).outcome,
      "applied",
    );
    assert.deepEqual(f.provider.writes(), []);
  });

  test("a newer same-Task plan displaces an older witnessed plan", async (t) => {
    const f = await fixture(t);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      plan: { kind: "intervals", intervals: [interval] },
      task: { name: "track", listId, taskId },
    };
    delete plan.record;
    delete plan.actual;
    const result = await f.run(plan);
    assert(result.receipt);
    const clock = nativeRequest(plan, result.receipt.digest, interval);
    const binding = (await f.run({ ...clock, stage: "prepare", before: null }))
      .clock?.slots[0]?.binding;
    assert(binding);
    assert.equal(
      (await f.run({ ...clock, stage: "witness", binding })).outcome,
      "applied",
    );
    const later = await f.run({
      ...plan,
      activityId: "later-plan",
      evidenceRef: "explicit move",
      plan: {
        kind: "intervals",
        intervals: [localMorning("2026-12-26", "14:00", "14:30")],
      },
    });
    assert.equal(later.receipt?.phase, "done");
    const replay = await f.resume(plan);
    assert.equal(replay.issue?.code, "native-clock-newer-intent");
    assert.equal(replay.clock?.state, "superseded");
    assert.equal(replay.clock.slots[0]?.witnessedAt, undefined);
    assert.deepEqual(replay.clock.slots[0]?.historicalWitnesses, [
      clock.observedAt,
    ]);
    assert.deepEqual(f.provider.writes(), []);
  });

  test("superseded prepared clock is an uncertain forecast hold until native release", async (t) => {
    const f = await fixture(t);
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      plan: {
        kind: "minutes",
        date: "2026-12-26",
        minutes: 30,
        basis: "override",
      },
      task: { name: "track", listId, taskId },
    };
    delete plan.record;
    delete plan.actual;
    const first = await f.run(plan);
    assert(first.receipt);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const clock = nativeRequest(plan, first.receipt.digest, interval);
    const prepared = await f.run({ ...clock, stage: "prepare", before: null });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding);
    await f.run({
      ...plan,
      sessionId: "newer-plan",
      evidenceRef: "newer plan",
    });

    const forecast = () =>
      f.run({
        action: "inspect",
        target: plan.target,
        forecast: {
          horizon: {
            start: "2026-12-26T00:00:00Z",
            end: "2026-12-26T03:00:00Z",
          },
        },
      });
    assert.equal((await forecast()).forecast?.uncertainNativeHolds, 1);
    assert.equal(
      (
        await f.run({
          ...clock,
          stage: "release",
          binding,
          observed: interval,
        })
      ).issue?.code,
      "native-clock-mismatch",
    );
    const released = await f.run({
      ...clock,
      stage: "release",
      binding,
      observed: null,
    });
    assert.equal(released.outcome, "applied");
    assert(released.clock?.slots[0]?.releasedAt);
    const observed = await forecast();
    assert.equal(observed.forecast?.uncertainNativeHolds, 0);
    assert.deepEqual(observed.forecast?.reservations.busy, []);
    assert.equal(f.provider.writes().length, 0);
  });

  test("inserting elapsed work keeps the original continuation identity", async (t) => {
    const f = await fixture(t);
    const first = localMorning("2026-12-26", "09:00", "09:30");
    const inserted = localMorning("2026-12-26", "10:00", "10:30");
    const last = localMorning("2026-12-26", "11:00", "11:30");
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId } as const,
      actual: {
        kind: "measured",
        intervals: [first, last].map((interval) => ({
          ...interval,
          evidence: { source: "timer" as const, ref: interval.start },
        })),
      },
    };
    delete intent.record;
    const original = await f.run(intent);
    assert(original.receipt);
    const readOccurrence = (report: typeof original, index: number) => {
      const slot = report.clock?.slots[index];
      return slot && "occurrenceId" in slot ? slot.occurrenceId : undefined;
    };
    const occurrenceId = readOccurrence(original, 1);
    assert(occurrenceId);
    const revised = await f.run({
      ...intent,
      supersedes: original.receipt.digest,
      actual: {
        kind: "measured",
        intervals: [first, inserted, last].map((interval) => ({
          ...interval,
          evidence: { source: "timer", ref: interval.start },
        })),
      },
    });
    assert.equal(revised.receipt?.revision, 2);
    assert.deepEqual(revised.clock?.slots[1]?.interval, inserted);
    assert.notEqual(readOccurrence(revised, 1), occurrenceId);
    assert.deepEqual(revised.clock?.slots[2]?.interval, last);
    assert.equal(readOccurrence(revised, 2), occurrenceId);
    assert.equal(readOccurrence(await f.resume(intent), 2), occurrenceId);
    assert(revised.receipt);
    const after = localMorning("2026-12-26", "11:00", "11:35");
    const correction = {
      ...intent,
      supersedes: revised.receipt.digest,
      actual: {
        kind: "measured",
        intervals: [first, inserted, after].map((interval) => ({
          ...interval,
          evidence: { source: "timer", ref: interval.end },
        })),
      },
    };
    const refused = await f.run(correction);
    assert(refused.receipt);
    assert.equal(
      refused.issue?.code,
      "native-clock-continuation-reconciliation",
    );
    const corrected = await f.run({
      ...correction,
      supersedes: refused.receipt.digest,
      clockCorrections: [{ before: last, after }],
    });
    assert.deepEqual(corrected.clock?.slots[2]?.interval, after);
    assert.equal(readOccurrence(corrected, 2), occurrenceId);
  });

  test("Task creation needs native boundaries and survives a provider outage during witness", async (t) => {
    const f = await fixture(t);
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      plan: {
        kind: "minutes",
        date: "2026-12-27",
        minutes: 35,
        basis: "override",
      },
      task: {
        name: "create",
        listId,
        sourceOccurrenceId: "new-occurrence",
        title: "Next example",
        doDate: "2026-12-27",
      },
    };
    delete plan.actual;
    delete plan.record;
    const pending = await f.run(plan);
    assert.equal(pending.issue?.code, "native-clock-pending");
    assert.equal(pending.task?.doDate, "2026-12-27");
    assert.match(
      pending.issue?.next ?? "",
      /Chrome on the originating machine first.*Mac mini only if/u,
    );
    assert.equal(pending.clock?.state, "pending");
    assert(pending.receipt);
    const interval = localMorning("2026-12-27", "10:00", "10:35");
    const coordinates = nativeRequest(
      plan,
      pending.receipt.digest,
      interval,
      "created-task",
    );
    const requested: ClockRequest = {
      ...coordinates,
      stage: "prepare",
      before: null,
    };
    const prepared = await f.run(requested);
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding, JSON.stringify(prepared));
    assert.equal(prepared.outcome, "pending");
    assert.equal(prepared.issue?.next, pending.issue?.next);
    const resumed = await f.resume(plan);
    assert.equal(resumed.receipt?.digest, pending.receipt.digest);
    assert.equal(resumed.clock?.slots[0]?.binding, binding);
    assert.equal(resumed.task?.taskId, pending.task?.taskId);
    assert.equal((await f.run(requested)).clock?.slots[0]?.binding, binding);
    const reservations = (
      await f.run({
        action: "inspect",
        target: moduleTarget,
        sessionId: "different-session",
        forecast: {
          horizon: {
            start: "2026-12-27T02:30:00+00:00",
            end: "2026-12-27T03:00:00+00:00",
          },
        },
      })
    ).forecast?.reservations;
    assert.equal(reservations?.complete, true);
    assert.deepEqual(reservations?.busy, [
      { start: "2026-12-27T02:30:00.000Z", end: "2026-12-27T02:35:00.000Z" },
    ]);
    const witnessed: ClockRequest = {
      ...coordinates,
      stage: "witness",
      binding,
      observedAt: new Date().toISOString(),
    };
    assert.equal(
      (
        await f.run({
          ...witnessed,
          interval: localMorning("2026-12-27", "10:00", "10:30"),
        })
      ).issue?.code,
      "native-clock-mismatch",
    );
    f.provider.available = false;
    assert.equal((await f.run(witnessed)).issue?.code, "tasks-unavailable");
    f.provider.available = true;
    const applied = await f.run(witnessed);
    assert.equal(applied.outcome, "applied", JSON.stringify(applied));
    assert.equal(applied.clock?.slots[0]?.current, true);
    assert.equal((await f.run(witnessed)).outcome, "applied");
    const historical = await f.resume(plan);
    assert.equal(historical.clock?.state, "witnessed");
    assert.equal(historical.clock?.slots[0]?.current, false);
    assert.equal(
      (await f.run({ action: "inspect", target: plan.target })).page
        ?.pendingCount,
      0,
    );
    const actual = localMorning("2026-12-27", "13:00", "13:40");
    const completedPlan: FinishIntent = {
      ...plan,
      action: "commit",
      supersedes: pending.receipt.digest,
      record: f.moduleRecord,
      actual: {
        kind: "measured",
        intervals: [
          { ...actual, evidence: { source: "timer", ref: "actual-work" } },
        ],
      },
    };
    delete completedPlan.task;
    delete completedPlan.plan;
    const work = await f.run(completedPlan);
    assert(work.receipt);
    assert.equal(work.clock?.grade, "measured");
    assert.deepEqual(work.clock?.slots[0]?.interval, actual);
    const edit = nativeRequest(
      completedPlan,
      work.receipt.digest,
      actual,
      "created-task",
    );
    const actualPrepared = await f.run({
      ...edit,
      stage: "prepare",
      before: interval,
    });
    const actualBinding = actualPrepared.clock?.slots[0]?.binding;
    assert(actualBinding);
    assert.equal(
      (await f.run({ ...edit, stage: "witness", binding: actualBinding }))
        .outcome,
      "applied",
    );
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("native reschedule keeps duration, refuses manual drift and checks refreshed provider day", async (t) => {
    const f = await fixture(t);
    const intent: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      task: { name: "change", listId, taskId, doDate: "2026-12-28" },
    };
    delete intent.record;
    delete intent.actual;
    const request = await f.run(intent);
    assert(request.receipt);
    assert.equal(request.issue?.code, "native-clock-pending");
    assert.equal(request.task?.doDate, "2026-12-26");
    const before = localMorning("2026-12-26", "10:00", "10:35");
    const interval = localMorning("2026-12-28", "10:00", "10:35");
    const coordinates = nativeRequest(intent, request.receipt.digest, interval);
    const prepare: ClockRequest = { ...coordinates, stage: "prepare", before };
    const manual = await f.run(prepare);
    assert.equal(manual.issue?.code, "native-clock-manual-edit");
    const approval = {
      ...prepare,
      replaceRef: "owner-confirmed-exact-prior-block",
    };
    const bare = await f.run(approval);
    assert.equal(bare.issue?.code, "native-clock-manual-edit");
    assert.equal(bare.clock?.slots[0]?.binding, undefined);
    const task = f.provider.tasks[0];
    assert(task);
    task.etag = '"metadata-v2"';
    const stale = await f.run({
      ...approval,
      replacementObservation: manual.issue?.replacementObservation,
    });
    assert.equal(stale.issue?.code, "native-clock-manual-edit");
    assert(stale.issue?.replacementObservation);
    assert.notEqual(
      stale.issue.replacementObservation,
      manual.issue?.replacementObservation,
    );
    const prepared = await f.run({
      ...approval,
      replacementObservation: stale.issue.replacementObservation,
    });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding, JSON.stringify(prepared));
    const witness = {
      ...coordinates,
      stage: "witness",
      binding,
      observedAt: new Date().toISOString(),
    };
    assert.equal((await f.run(witness)).issue?.code, "native-clock-mismatch");
    task.due = "2026-12-28T00:00:00.000Z";
    task.etag = '"after-native-save"';
    task.updated = "2026-12-27T06:00:00.000Z";
    assert.equal((await f.run(witness)).issue?.code, "stale-task-register");
    const { config, tasks } = await loadCohortTasksConfig(f.configPath);
    const refresh = await readTaskRegister({
      target: configuredTaskTarget(config, moduleTarget),
      reader: createGoogleTaskRefreshReader(
        tasks.credentials.scheduledRead,
        f.provider,
      ),
      taskId,
    });
    assert.equal(refresh.outcome, "read");
    assert.deepEqual(
      refresh.tasks.map((row) => [row.taskId, row.doDate]),
      [[taskId, "2026-12-28"]],
    );
    const applied = await f.run(witness);
    assert.equal(applied.outcome, "applied", JSON.stringify(applied));
    assert.equal(applied.task?.doDate, "2026-12-28");
    assert.deepEqual(applied.receipt?.plan, {
      kind: "intervals",
      intervals: [interval],
    });
    const refreshed = await f.resume(intent);
    assert.deepEqual(refreshed.receipt?.plan, applied.receipt?.plan);
    assert.equal(refreshed.effort?.plannedMinutes, 35);
    assert.equal(refreshed.receipt?.initialPlan?.kind, "minutes");
    assert.equal(f.provider.writes().length, 0);
  });

  function createContinuation(
    f: Awaited<ReturnType<typeof fixture>>,
    occurrenceId: string,
  ) {
    const plan = {
      schemaVersion: 1,
      operationId: "split-continuation",
      target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
      listId,
      expectedSnapshot: taskExecutionSnapshot(f.provider.tasks),
      operation: { name: "create", title: "Second spell" },
      sourceOccurrenceId: occurrenceId,
      policyVersion: "first-party-tasks-v1",
    };
    return (
      reconcileCreate?: Parameters<
        typeof applyConfiguredTaskMutation
      >[0]["reconcileCreate"],
    ) =>
      applyConfiguredTaskMutation({
        configPath: f.configPath,
        plan,
        ...(reconcileCreate && { reconcileCreate }),
        executionMode: "evidenced",
        requesters: { read: f.provider, write: f.provider },
      });
  }

  test("split continuation rechecks published parent bytes before the first send", async (t) => {
    const f = await fixture(t);
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId },
      actual: {
        kind: "measured",
        intervals: [
          localMorning("2026-12-26", "09:00", "09:30"),
          localMorning("2026-12-26", "10:00", "10:30"),
        ].map((interval) => ({
          ...interval,
          evidence: { source: "timer", ref: interval.start },
        })),
      },
    };
    const parent = await f.run(intent);
    const record = parent.receipt?.record;
    const continuation = parent.clock?.slots[1];
    assert(record && continuation && "occurrenceId" in continuation);
    const path = join(f.moduleRoot, record.path);
    const original = await readFile(path);
    const create = createContinuation(f, continuation.occurrenceId);

    await unlink(path);
    const missing = await create();
    assert.equal(missing.outcome, "conflict", JSON.stringify(missing));
    assert.equal(f.provider.writes().length, 0);
    await writeFile(path, original);

    const changeDuringPreflight = f.provider.listCount + 2;
    f.provider.afterList = async (count) => {
      if (count === changeDuringPreflight)
        await writeFile(
          path,
          "Owner changed the parent after authority resolution.",
        );
    };
    const changed = await create();
    assert.equal(changed.code, "record-drift", JSON.stringify(changed));
    assert.equal(f.provider.writes().length, 0);

    delete f.provider.afterList;
    await writeFile(path, original);
    f.provider.afterPost = () => {
      f.provider.available = false;
    };
    const created = await create();
    assert.equal(created.outcome, "uncertain", JSON.stringify(created));
    assert.equal(created.taskId, "created-task");
    delete f.provider.afterPost;
    f.provider.available = true;
    await unlink(path);
    const recovered = await create();
    assert.equal(recovered.code, "native-clock-continuation-pending");
    assert.equal(recovered.taskId, created.taskId);
    assert.equal(recovered.operationId, created.operationId);
    assert.equal(recovered.registerFresh, true);
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  async function plannedSplit(f: Awaited<ReturnType<typeof fixture>>) {
    const first = localMorning("2026-12-26", "09:00", "09:30");
    const second = localMorning("2026-12-26", "10:00", "10:30");
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      task: { name: "track", listId, taskId },
      plan: { kind: "intervals", intervals: [first, second] },
    };
    delete plan.record;
    delete plan.actual;
    const scheduled = await f.run(plan);
    const continuation = scheduled.clock?.slots[1];
    assert(scheduled.receipt && continuation && "occurrenceId" in continuation);
    const digest = scheduled.receipt.digest;
    return {
      plan,
      first,
      second,
      digest,
      occurrenceId: continuation.occurrenceId,
      close: () =>
        f.run({
          ...plan,
          action: "commit",
          supersedes: digest,
          evidenceRef: "shorter-actual",
          actual: {
            kind: "measured",
            intervals: [
              { ...first, evidence: { source: "timer", ref: first.start } },
            ],
          },
        }),
    };
  }

  async function syncFixtureRegister(f: Awaited<ReturnType<typeof fixture>>) {
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: f.provider.tasks.map((task) => ({
        task_id: task.id,
        title: task.title,
        notes: task.notes,
        ...(task.due && { do_date: task.due.slice(0, 10) }),
        status: task.deleted
          ? "cancelled"
          : task.status === "completed"
            ? "completed"
            : "open",
      })),
    });
  }

  test("short actual work requires reconciliation of an allocated planned continuation", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const { plan, first, second, digest } = split;
    const created = await createContinuation(f, split.occurrenceId)();
    assert.equal(created.code, "native-clock-continuation-pending");
    assert.equal(created.taskId, "created-task");
    const child = f.provider.tasks.find(({ id }) => id === created.taskId);
    assert(child);
    child.due = "2026-12-26T00:00:00.000Z";
    await syncFixtureRegister(f);
    const originalClock = nativeRequest(plan, digest, first);
    const originalPrepared = await f.run({
      ...originalClock,
      stage: "prepare",
      before: null,
    });
    const originalBinding = originalPrepared.clock?.slots[0]?.binding;
    assert(originalBinding, JSON.stringify(originalPrepared));
    await f.run({
      ...originalClock,
      stage: "witness",
      binding: originalBinding,
    });
    const clock = nativeRequest(plan, digest, second, created.taskId, 1);
    const prepared = await f.run({ ...clock, stage: "prepare", before: null });
    const binding = prepared.clock?.slots[1]?.binding;
    assert(binding, JSON.stringify(prepared));
    const witnessed = await f.run({ ...clock, stage: "witness", binding });
    assert.equal(witnessed.clock?.slots[1]?.current, true);

    const actual = await split.close();
    assert(actual.receipt);
    const actualClock = nativeRequest(plan, actual.receipt.digest, first);
    const premature = await f.run({
      ...actualClock,
      stage: "prepare",
      before: first,
    });
    const prematureBinding = premature.clock?.slots[0]?.binding;
    const gated = prematureBinding
      ? await f.run({
          ...actualClock,
          stage: "witness",
          binding: prematureBinding,
        })
      : premature;
    assert.equal(
      gated.issue?.code,
      "native-clock-surplus-continuation",
      JSON.stringify(gated),
    );
    assert.equal(
      actual.issue?.code,
      "native-clock-surplus-continuation",
      JSON.stringify(actual),
    );
    assert.equal((await f.resume(plan)).issue?.code, actual.issue?.code);
    const inspection = await f.run({
      action: "inspect",
      target: plan.target,
      sessionId: plan.sessionId,
    });
    assert.deepEqual(inspection.pending?.[0]?.clock, actual.receipt?.clock);
    f.provider.available = false;
    const disconnected = await f.run({
      action: "inspect",
      target: plan.target,
      sessionId: plan.sessionId,
      taskId,
    });
    assert.equal(disconnected.outcome, "inspected");
    assert.equal(disconnected.page?.pendingCount, 1);
    assert.equal(disconnected.recent?.[0]?.digest, actual.receipt.digest);
    assert.equal(disconnected.pending?.[0]?.digest, actual.receipt.digest);
    assert.equal(disconnected.pending?.[0]?.clock?.state, "pending");
    assert.equal(
      disconnected.pending?.[0]?.clock?.limitation,
      "surplus-unavailable",
    );
    assert.deepEqual(disconnected.latestRecord, inspection.latestRecord);
    assert(disconnected.latestRecord);
    assert.equal(disconnected.tasks?.freshness, "register-only");
    assert.equal(disconnected.tasks?.entries[0]?.taskId, taskId);
    assert(
      disconnected.observations?.some(
        ({ code }) => code === "native-clock-surplus-unavailable",
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(disconnected),
      /Private fixture request failure/u,
    );
    f.provider.available = true;

    const surplus = actual.clock?.surplusContinuations?.[0];
    assert(surplus);
    assert.equal(surplus.taskId, child.id);
    assert.equal(surplus.binding, binding);
    assert.equal(child.status, "needsAction");
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );

    const release = () =>
      f.run({
        ...clock,
        stage: "release",
        binding,
        observed: null,
        observedAt: new Date().toISOString(),
      });
    assert.equal((await release()).issue?.code, "native-clock-mismatch");
    child.status = "completed";
    child.completed = completedAt;
    child.notes = "Owner kept the completed Task and its notes.";
    delete child.due;
    await syncFixtureRegister(f);

    const released = await release();
    assert.equal(released.outcome, "applied", JSON.stringify(released));
    assert.equal(released.clock?.slots[1]?.witnessedAt, undefined);
    assert.deepEqual(released.clock?.slots[1]?.historicalWitnesses, [
      witnessed.clock?.slots[1]?.witnessedAt,
    ]);
    assert(released.clock?.slots[1]?.releasedAt);
    assert.equal(released.clock?.state, "superseded");
    const preparedActual = await f.run({
      ...actualClock,
      stage: "prepare",
      before: first,
    });
    const actualBinding = preparedActual.clock?.slots[0]?.binding;
    assert(actualBinding, JSON.stringify(preparedActual));
    const matched = await f.run({
      ...actualClock,
      stage: "witness",
      binding: actualBinding,
    });
    assert.equal(matched.outcome, "applied", JSON.stringify(matched));
    assert.equal((await f.resume(plan)).effort?.plannedMinutes, 60);
    assert.equal(child.completed, completedAt);
    assert.equal(child.notes, "Owner kept the completed Task and its notes.");
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("short actual work recovers an unknown surplus create without a second send", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const create = createContinuation(f, split.occurrenceId);
    f.provider.afterPost = () => {
      throw new Error("Fixture lost the create reply.");
    };
    assert.equal((await create()).code, "provider-outcome-unknown");
    delete f.provider.afterPost;

    const actual = await split.close();
    assert.equal(actual.issue?.code, "native-clock-surplus-continuation");
    assert.equal(actual.clock?.surplusContinuations?.[0]?.taskId, undefined);
    assert.equal((await create()).code, "unknown-create-outcome");
    const recovered = await create({
      taskId: "created-task",
      ownerRef: "Fixture exact existing Task from the authorized provider.",
    });
    assert.equal(recovered.taskId, "created-task", JSON.stringify(recovered));
    assert.equal(recovered.registerFresh, true);
    const release = await f.run({
      ...nativeRequest(
        split.plan,
        split.digest,
        split.second,
        recovered.taskId,
        1,
      ),
      stage: "release",
      observed: null,
    });
    assert.equal(release.outcome, "applied", JSON.stringify(release));
    assert(release.clock?.slots[1]?.releasedAt);
    assert.equal(
      (await f.resume(split.plan)).issue?.code,
      "native-clock-pending",
    );
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("short actual work preserves an owner-retained manual placement", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const created = await createContinuation(f, split.occurrenceId)();
    assert.equal(created.taskId, "created-task");
    const child = f.provider.tasks.find(({ id }) => id === created.taskId);
    assert(child);
    const manual = localMorning("2026-12-27", "10:00", "10:30");
    child.due = "2026-12-27T00:00:00.000Z";
    child.notes = "Manually scheduled for independent work.";
    child.status = "completed";
    child.completed = completedAt;
    child.etag = '"retained-placement"';
    await syncFixtureRegister(f);
    const actual = await split.close();
    assert.equal(actual.issue?.code, "native-clock-surplus-continuation");
    assert(actual.receipt);
    const release = {
      ...nativeRequest(
        split.plan,
        split.digest,
        split.second,
        created.taskId,
        1,
      ),
      stage: "release",
      observed: manual,
    };
    assert.equal((await f.run(release)).issue?.code, "native-clock-mismatch");
    const retained = await f.run({
      ...release,
      retainRef: "Owner retained this exact independent placement.",
    });
    assert.equal(retained.outcome, "applied", JSON.stringify(retained));
    assert.equal(
      (await f.resume(split.plan)).issue?.code,
      "native-clock-pending",
    );
    const actualClock = nativeRequest(
      split.plan,
      actual.receipt.digest,
      split.first,
    );
    const prepared = await f.run({
      ...actualClock,
      stage: "prepare",
      before: null,
    });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding, JSON.stringify(prepared));
    const matched = await f.run({ ...actualClock, stage: "witness", binding });
    assert.equal(matched.outcome, "applied", JSON.stringify(matched));

    for (let index = 0; index < 9; index++) {
      const newer = await f.run({
        action: "plan",
        target: split.plan.target,
        definitionSha256: split.plan.definitionSha256,
        sessionId: `later-session-${index}`,
        activityId: "later-study",
        date: "2026-12-28",
        kind: "lecture",
        title: "Later work",
        evidenceRef: `later-plan-${index}`,
        plan: {
          kind: "minutes",
          date: "2026-12-28",
          minutes: 15,
          basis: "override",
        },
      });
      assert.equal(newer.outcome, "applied", JSON.stringify(newer));
    }
    const inspect = (pendingOffset?: number) =>
      f.run({ action: "inspect", target: split.plan.target, pendingOffset });
    const beforeDrift = await inspect();
    assert.equal(beforeDrift.page?.recentCount, 10);
    assert.equal(beforeDrift.recent?.length, 8);
    assert(
      !beforeDrift.recent?.some(
        ({ digest }) => digest === actual.receipt?.digest,
      ),
    );
    assert.equal(beforeDrift.page?.pendingCount, 0);

    // A same-day native time edit changes the provider version and leaves the mirror intact.
    child.etag = '"owner-changed-the-clock"';
    const beforeInspect = f.provider.requests.length;
    const discovered = await inspect();
    const listReads = f.provider.requests
      .slice(beforeInspect)
      .filter(({ url }) => url.endsWith("/tasks"));
    assert.equal(listReads.length, 1);
    assert.equal(discovered.page?.pendingCount, 1);
    assert.equal(discovered.pending?.[0]?.digest, actual.receipt.digest);
    assert.equal(
      discovered.pending?.[0]?.clock?.surplusContinuations?.[0]?.taskId,
      child.id,
    );
    const nextPage = await inspect(1);
    assert.equal(nextPage.page?.pendingCount, 1);
    assert.deepEqual(nextPage.pending, []);

    const reopened = await f.resume(split.plan);
    assert.equal(reopened.issue?.code, "native-clock-surplus-continuation");
    assert.equal(reopened.clock?.surplusContinuations?.[0]?.taskId, child.id);
    const refreshed = await f.run({
      ...release,
      observed: localMorning("2026-12-27", "11:00", "11:30"),
      observedAt: new Date().toISOString(),
      binding: retained.clock?.slots[1]?.binding,
      retainRef: "Owner confirmed the revised independent placement.",
    });
    assert.equal(refreshed.outcome, "applied", JSON.stringify(refreshed));
    const resumed = await f.resume(split.plan);
    assert.equal(resumed.outcome, "applied", JSON.stringify(resumed));
    const resolved = await inspect();
    assert.equal(resolved.page?.pendingCount, 0);
    assert.deepEqual(resolved.pending, []);

    assert.equal(
      resumed.clock?.slots[0]?.witnessedAt,
      matched.clock?.slots[0]?.witnessedAt,
    );
    assert.equal(child.status, "completed");
    assert.equal(child.completed, completedAt);
    assert.equal(child.due, "2026-12-27T00:00:00.000Z");
    assert.equal(child.notes, "Manually scheduled for independent work.");
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("short actual work accepts an independently verified surplus cancellation", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const created = await createContinuation(f, split.occurrenceId)();
    assert.equal(created.taskId, "created-task");
    assert.equal(
      (await split.close()).issue?.code,
      "native-clock-surplus-continuation",
    );
    const canceled = await applyConfiguredTaskMutation({
      configPath: f.configPath,
      plan: {
        schemaVersion: 1,
        operationId: "explicit-surplus-cancellation",
        target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
        listId,
        expectedSnapshot: taskExecutionSnapshot(f.provider.tasks),
        operation: { name: "cancel", taskId: created.taskId },
        policyVersion: "first-party-tasks-v1",
      },
      executionMode: "evidenced",
      requesters: { read: f.provider, write: f.provider },
    });
    assert.equal(canceled.outcome, "applied", JSON.stringify(canceled));
    assert.equal(
      (await f.resume(split.plan)).issue?.code,
      "native-clock-pending",
    );
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST", "DELETE"],
    );
  });

  test("short actual work checks the original surplus identity after a restore", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const created = await createContinuation(f, split.occurrenceId)();
    assert.equal(created.taskId, "created-task");
    const provider = f.provider.tasks.find(({ id }) => id === created.taskId);
    assert(provider);
    provider.due = "2026-12-26T00:00:00.000Z";
    await syncFixtureRegister(f);
    const originalClock = nativeRequest(split.plan, split.digest, split.first);
    const original = await f.run({
      ...originalClock,
      stage: "prepare",
      before: null,
    });
    const originalBinding = original.clock?.slots[0]?.binding;
    assert(originalBinding);
    const originalWitness = await f.run({
      ...originalClock,
      stage: "witness",
      binding: originalBinding,
    });
    assert.equal(originalWitness.clock?.slots[0]?.current, true);
    const childClock = nativeRequest(
      split.plan,
      split.digest,
      split.second,
      provider.id,
      1,
    );
    const prepared = await f.run({
      ...childClock,
      stage: "prepare",
      before: null,
    });
    const binding = prepared.clock?.slots[1]?.binding;
    assert(binding);
    const witnessed = await f.run({ ...childClock, stage: "witness", binding });
    const witnessedAt = witnessed.clock?.slots[1]?.witnessedAt;
    assert(witnessedAt);
    provider.deleted = true;
    const store = createFileTaskLifecycleStore({
      stateRoot: f.stateRoot,
      excludedRoots: [f.config.driveMount],
    });
    await store.withMutation(async (session) => {
      const existing = (await session.read()).entries.find(
        ({ occurrenceId }) => occurrenceId === split.occurrenceId,
      );
      assert(existing);
      await session.record({
        ...existing,
        providers: [
          ...existing.providers,
          { canonical: { listId, taskId: "restored-task" }, aliases: [] },
        ],
      });
    });
    f.provider.tasks.push({ ...provider, id: "restored-task", deleted: true });
    await syncFixtureRegister(f);
    assert.equal((await split.close()).issue?.code, "native-clock-pending");

    delete provider.deleted;
    const replacement = f.provider.tasks.find(
      ({ id }) => id === "restored-task",
    );
    assert(replacement);
    delete replacement.deleted;
    provider.notes = "Original retained notes.";
    await syncFixtureRegister(f);
    const historicalCancel = await applyConfiguredTaskMutation({
      configPath: f.configPath,
      plan: {
        schemaVersion: 1,
        operationId: "historical-surplus-cancellation",
        target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
        listId,
        expectedSnapshot: taskExecutionSnapshot(f.provider.tasks),
        operation: { name: "cancel", taskId: provider.id },
        policyVersion: "first-party-tasks-v1",
      },
      executionMode: "evidenced",
      requesters: { read: f.provider, write: f.provider },
    });
    assert.equal(
      historicalCancel.code,
      "superseded-task",
      JSON.stringify(historicalCancel),
    );
    provider.status = "completed";
    provider.completed = completedAt;
    await syncFixtureRegister(f);
    const reopened = await f.resume(split.plan);
    assert.equal(reopened.issue?.code, "native-clock-surplus-continuation");
    assert.deepEqual(
      reopened.clock?.surplusContinuations?.map(({ taskId }) => taskId),
      [created.taskId, replacement.id],
    );
    const wrong = await f.run({
      ...childClock,
      stage: "release",
      taskId,
      observed: null,
    });
    assert.equal(wrong.issue?.code, "native-clock-mismatch");
    const release = (id: string, ownBinding?: string) =>
      f.run({
        ...childClock,
        stage: "release",
        taskId: id,
        ...(ownBinding && { binding: ownBinding }),
        observed: null,
        observedAt: new Date().toISOString(),
      });
    delete provider.due;
    delete replacement.due;
    await syncFixtureRegister(f);
    assert.equal(
      (await release(replacement.id, binding)).issue?.code,
      "native-clock-mismatch",
    );
    const firstRelease = await release(replacement.id);
    assert.equal(firstRelease.outcome, "applied", JSON.stringify(firstRelease));
    assert.deepEqual(
      firstRelease.clock?.slots[1]?.otherReleases?.map(({ taskId }) => taskId),
      [replacement.id],
    );
    assert.deepEqual(
      (await f.resume(split.plan)).clock?.surplusContinuations?.map(
        ({ taskId }) => taskId,
      ),
      [provider.id],
    );
    const secondRelease = await release(provider.id, binding);
    assert.equal(
      secondRelease.outcome,
      "applied",
      JSON.stringify(secondRelease),
    );
    assert.deepEqual(secondRelease.clock?.slots[1]?.historicalWitnesses, [
      witnessedAt,
    ]);
    assert(secondRelease.clock?.slots[1]?.releasedAt);
    assert.equal((await release(replacement.id)).outcome, "applied");
    assert.equal(
      (await f.resume(split.plan)).issue?.code,
      "native-clock-pending",
    );
    assert.equal(provider.status, "completed");
    assert.equal(provider.completed, completedAt);
    assert.equal(provider.notes, "Original retained notes.");
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("short actual work ignores an unallocated planned continuation", async (t) => {
    const f = await fixture(t);
    const split = await plannedSplit(f);
    const actual = await split.close();
    assert.equal(actual.issue?.code, "native-clock-pending");
    assert.equal(actual.clock?.slots.length, 1);
    const refused = await createContinuation(f, split.occurrenceId)();
    assert.equal(refused.code, "native-clock-continuation-mismatch");
    assert.equal(f.provider.writes().length, 0);
  });

  test("split actual intervals bind separate occurrences while preserving completion", async (t) => {
    const f = await fixture(t);
    f.provider.tasks[0] = {
      ...originalTask,
      status: "completed",
      completed: completedAt,
      hidden: true,
    };
    const intervals = [
      localMorning("2026-12-26", "08:45", "09:00"),
      localMorning("2026-12-26", "09:30", "09:50"),
    ];
    const intent: FinishIntent = {
      ...f.moduleIntent,
      actual: {
        kind: "measured",
        intervals: intervals.map((interval, index) => ({
          ...interval,
          evidence: { source: "observed", ref: `timer-${index}` },
        })),
      },
    };
    const pending = await f.run(intent);
    assert(pending.receipt);
    assert.equal(pending.effort?.measuredMinutes, 35);
    const first = pending.clock?.slots[0];
    const second = pending.clock?.slots[1];
    assert(first && "interval" in first && first.interval);
    assert(
      second &&
        "interval" in second &&
        second.interval &&
        "occurrenceId" in second &&
        second.occurrenceId,
    );
    const original = nativeRequest(
      intent,
      pending.receipt.digest,
      first.interval,
    );
    const prepared = await f.run({
      ...original,
      stage: "prepare",
      before: null,
    });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding);
    const firstWitness = await f.run({
      ...original,
      stage: "witness",
      binding,
    });
    assert.equal(firstWitness.issue?.code, "native-clock-pending");
    assert.equal(firstWitness.clock?.slots[0]?.current, true);
    const wrong = nativeRequest(
      intent,
      pending.receipt.digest,
      second.interval,
      taskId,
      1,
    );
    assert.equal(
      (await f.run({ ...wrong, stage: "prepare", before: null })).issue?.code,
      "native-clock-mismatch",
    );

    const occurrence = {
      configPath: f.configPath,
      target: moduleTarget,
      listId,
      occurrenceId: second.occurrenceId,
    };
    assert.equal(await isConfiguredFinishContinuation(occurrence), true);
    assert.equal(
      await isConfiguredFinishContinuation({
        ...occurrence,
        listId: "other-list",
      }),
      false,
    );

    const continuation = "continuation";
    f.provider.tasks.push({
      ...originalTask,
      id: continuation,
      title: "01 Sets (part 2)",
      status: "completed",
      completed: completedAt,
    });
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: [
        {
          task_id: taskId,
          title: originalTask.title,
          notes,
          do_date: "2026-12-26",
          status: "completed",
        },
        {
          task_id: continuation,
          title: "01 Sets (part 2)",
          notes,
          do_date: "2026-12-26",
          status: "completed",
        },
      ],
    });
    const split = nativeRequest(
      intent,
      pending.receipt.digest,
      second.interval,
      continuation,
      1,
    );
    assert.equal(
      (await f.run({ ...split, stage: "prepare", before: null })).issue?.code,
      "native-clock-continuation-mismatch",
    );
    await createFileTaskLifecycleStore({
      stateRoot: f.stateRoot,
      excludedRoots: [f.config.driveMount],
    }).withMutation((session) =>
      session.record({
        target: { kind: "module", key: "Y2S1/MH2100" },
        occurrenceId: second.occurrenceId,
        source: { kind: "finish", id: second.occurrenceId },
        disposition: "completed",
        recordedAt: completedAt,
        evidenceRef: "observed-distinct-completed-occurrence",
        providers: [
          { canonical: { listId, taskId: continuation }, aliases: [] },
        ],
      }),
    );
    const next = await f.run({ ...split, stage: "prepare", before: null });
    const splitBinding = next.clock?.slots[1]?.binding;
    assert(splitBinding, JSON.stringify(next));
    const parentTask = f.provider.tasks[0];
    assert(parentTask);
    parentTask.etag = "same-day-version-change";
    const drifted = await f.resume(intent);
    assert.equal(drifted.issue?.code, "native-clock-provider-drift");
    assert.equal(drifted.clock?.state, "pending");
    assert.equal(drifted.clock.slots[0]?.witnessedAt, undefined);
    assert.deepEqual(drifted.clock.slots[0]?.historicalWitnesses, [
      original.observedAt,
    ]);
    const blocked = await f.run({
      ...split,
      stage: "witness",
      binding: splitBinding,
      observedAt: new Date().toISOString(),
    });
    assert.equal(blocked.issue?.code, "native-clock-provider-drift");
    const renewed = await f.run({
      ...original,
      stage: "prepare",
      before: first.interval,
      observedAt: new Date().toISOString(),
    });
    const renewedBinding = renewed.clock?.slots[0]?.binding;
    assert(renewedBinding && renewedBinding !== binding);
    assert.equal(renewed.issue?.code, "native-clock-pending");
    assert.equal(
      (
        await f.run({
          ...original,
          stage: "witness",
          binding: renewedBinding,
          observedAt: new Date().toISOString(),
        })
      ).issue?.code,
      "native-clock-pending",
    );
    parentTask.due = "2026-12-27T00:00:00.000Z";
    await mirrorModuleProvider(f);
    assert.equal(
      (
        await f.run({
          ...split,
          stage: "witness",
          binding: splitBinding,
          observedAt: new Date().toISOString(),
        })
      ).issue?.code,
      "native-clock-provider-drift",
    );
    assert.equal(
      (await f.resume(intent)).issue?.code,
      "native-clock-provider-drift",
    );
    parentTask.due = "2026-12-26T00:00:00.000Z";
    await mirrorModuleProvider(f);
    const final = await f.run({
      ...split,
      stage: "witness",
      binding: splitBinding,
      observedAt: new Date().toISOString(),
    });
    assert.equal(final.outcome, "applied", JSON.stringify(final));
    const replay = await f.resume(intent);
    assert.equal(replay.effort?.measuredMinutes, 35);
    assert.equal(replay.task?.completedAt, completedAt);
    const later: FinishIntent = {
      ...intent,
      sessionId: "next-session",
      evidenceRef: "next-work",
      task: { name: "track", listId, taskId },
      actual: {
        kind: "measured",
        intervals: [
          {
            ...localMorning("2026-12-26", "10:00", "10:20"),
            start: "2026-12-26T10:00:25+08:00",
            end: "2026-12-26T10:20:55+08:00",
            evidence: { source: "timer", ref: "next-timer" },
          },
        ],
      },
    };
    delete later.record;
    const secondSession = await f.run(later);
    const continuationSlot = secondSession.clock?.slots[0];
    assert(
      continuationSlot &&
        "occurrenceId" in continuationSlot &&
        continuationSlot.occurrenceId,
    );
    assert(secondSession.receipt);
    assert.deepEqual(
      continuationSlot.interval,
      localMorning("2026-12-26", "10:00", "10:20"),
    );
    assert.equal(
      await isConfiguredFinishContinuation({
        ...occurrence,
        occurrenceId: continuationSlot.occurrenceId,
      }),
      true,
    );
    assert.equal(
      (
        await f.run({
          ...nativeRequest(
            later,
            secondSession.receipt.digest,
            localMorning("2026-12-26", "10:00", "10:20"),
          ),
          stage: "prepare",
          before: first.interval,
        })
      ).issue?.code,
      "native-clock-mismatch",
    );
    const child = "all-continuation";
    f.provider.tasks.push({
      ...parentTask,
      id: child,
      title: "01 Sets (next session)",
    });
    await mirrorModuleProvider(f);
    await createFileTaskLifecycleStore({
      stateRoot: f.stateRoot,
      excludedRoots: [f.config.driveMount],
    }).withMutation((session) =>
      session.record({
        target: { kind: "module", key: "Y2S1/MH2100" },
        occurrenceId: continuationSlot.occurrenceId,
        source: { kind: "finish", id: continuationSlot.occurrenceId },
        disposition: "completed",
        recordedAt: completedAt,
        evidenceRef: "verified-next-session-continuation",
        providers: [{ canonical: { listId, taskId: child }, aliases: [] }],
      }),
    );
    const continuationClock = nativeRequest(
      later,
      secondSession.receipt.digest,
      continuationSlot.interval,
      child,
    );
    const childPrepare = await f.run({
      ...continuationClock,
      stage: "prepare",
      before: null,
    });
    const childBinding = childPrepare.clock?.slots[0]?.binding;
    assert(childBinding);
    const childWitness = {
      ...continuationClock,
      stage: "witness",
      binding: childBinding,
    };
    parentTask.status = "needsAction";
    delete parentTask.completed;
    delete parentTask.hidden;
    await mirrorModuleProvider(f);
    assert.equal(
      (await f.run(childWitness)).issue?.code,
      "task-lifecycle-conflict",
    );
    parentTask.status = "completed";
    parentTask.completed = completedAt;
    parentTask.deleted = true;
    await mirrorModuleProvider(f);
    assert.equal(
      (await f.run(childWitness)).issue?.code,
      "task-identity-conflict",
    );
    delete parentTask.deleted;
    await mirrorModuleProvider(f);
    assert.equal((await f.run(childWitness)).outcome, "applied");
    assert.equal((await f.resume(intent)).clock?.state, "witnessed");
    assert.equal(f.provider.writes().length, 0);
  });

  test("moving an already witnessed plan carries its duration or an explicit replacement to the new day", async (t) => {
    const f = await fixture(t);
    const before = localMorning("2026-12-26", "10:00", "10:35");
    const plan: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      plan: { kind: "intervals", intervals: [before] },
      task: { name: "track", listId, taskId },
    };
    delete plan.record;
    delete plan.actual;
    const initial = await f.run(plan);
    assert(initial.receipt);
    const original = nativeRequest(plan, initial.receipt.digest, before);
    const placed = await f.run({ ...original, stage: "prepare", before });
    const originalBinding = placed.clock?.slots[0]?.binding;
    assert(originalBinding);
    assert.equal(
      (await f.run({ ...original, stage: "witness", binding: originalBinding }))
        .outcome,
      "applied",
    );

    const query = {
      action: "inspect",
      target: moduleTarget,
      forecast: { horizon: { start: before.start, end: before.end } },
    };
    const oldTime = {
      start: new Date(before.start).toISOString(),
      end: new Date(before.end).toISOString(),
    };
    assert.deepEqual((await f.run(query)).forecast?.reservations.busy, [
      oldTime,
    ]);
    const replacing = {
      listId,
      taskId,
      digest: initial.receipt.digest,
      sessionId: plan.sessionId,
      activityId: plan.activityId,
      before,
    };
    const scoped = {
      ...query,
      forecast: { ...query.forecast, replacing },
    };
    const available = (await f.run(scoped)).forecast?.reservations;
    assert.equal(available?.complete, true);
    assert.equal(available.replacingTaskId, taskId);
    assert.deepEqual(available.busy, []);
    const stale = await f.run({
      ...scoped,
      forecast: {
        ...scoped.forecast,
        replacing: {
          ...replacing,
          before: {
            ...before,
            end: localMorning("2026-12-26", "10:00", "10:01").end,
          },
        },
      },
    });
    assert.equal(stale.forecast?.reservations.complete, false);

    f.provider.available = false;
    const other = await f.run({
      ...plan,
      activityId: "unrelated-plan",
      evidenceRef: "independent-booking",
      plan: { kind: "intervals", intervals: [before] },
      task: {
        name: "create",
        listId,
        sourceOccurrenceId: "independent-booking",
        title: "Independent booking",
        doDate: before.start.slice(0, 10),
      },
    });
    f.provider.available = true;
    assert.equal(other.receipt?.phase, "prepared");
    assert.deepEqual((await f.run(scoped)).forecast?.reservations.busy, [
      oldTime,
    ]);

    const moved: FinishIntent = {
      ...plan,
      supersedes: initial.receipt.digest,
      task: { name: "change", listId, taskId, doDate: "2026-12-27" },
    };
    delete moved.plan;
    const pending = await f.run(moved);
    assert(pending.receipt);
    assert(pending.clock?.slots[0] && "minutes" in pending.clock.slots[0]);
    assert.equal(pending.clock.slots[0].minutes, 35);
    const interval = localMorning("2026-12-27", "10:00", "10:35");
    const request = nativeRequest(moved, pending.receipt.digest, interval);
    const prepared = await f.run({ ...request, stage: "prepare", before });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding);
    const task = f.provider.tasks[0];
    assert(task);
    task.due = "2026-12-27T00:00:00.000Z";
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: [
        {
          task_id: taskId,
          title: originalTask.title,
          notes,
          status: "open",
          do_date: "2026-12-27",
        },
      ],
    });
    const applied = await f.run({ ...request, stage: "witness", binding });
    assert.equal(applied.outcome, "applied");
    assert.deepEqual(applied.receipt?.plan, {
      kind: "intervals",
      intervals: [interval],
    });
    assert.equal((await f.resume(moved)).effort?.plannedMinutes, 35);

    const adjusted: FinishIntent = {
      ...moved,
      supersedes: pending.receipt.digest,
      plan: {
        kind: "minutes",
        date: "2026-12-28",
        minutes: 45,
        basis: "override",
      },
      task: { name: "change", listId, taskId, doDate: "2026-12-28" },
    };
    const explicit = await f.run(adjusted);
    assert(explicit.receipt);
    const requested = localMorning("2026-12-28", "10:00", "10:45");
    const coordinates = nativeRequest(
      adjusted,
      explicit.receipt.digest,
      requested,
    );
    const wrongDuration = await f.run({
      ...coordinates,
      interval: localMorning("2026-12-28", "10:00", "10:35"),
      stage: "prepare",
      before: interval,
    });
    assert.equal(wrongDuration.issue?.code, "native-clock-mismatch");
    const preparedAdjustment = await f.run({
      ...coordinates,
      stage: "prepare",
      before: interval,
    });
    const slot = preparedAdjustment.clock?.slots[0];
    assert(slot && "minutes" in slot);
    assert(slot.binding);
    assert.equal(slot.minutes, 45);
    assert.deepEqual(slot.interval, requested);
    assert.deepEqual(slot.before, interval);
    assert.deepEqual(f.provider.writes(), []);
  });

  test("an approved adjacent split plan reaches both native clock prepares", async (t) => {
    const f = await fixture(t);
    await mirrorModuleProvider(f);
    const skill = await mkdtemp(join(tmpdir(), "placed-finish-"));
    t.after(() => rm(skill, { force: true, recursive: true }));
    await cp("skills/finish", skill, { recursive: true });
    const first = {
      ...localMorning("2026-12-26", "09:00", "10:00"),
      end: "2026-12-27T03:00+08:00",
    };
    const second = localMorning("2026-12-27", "03:00", "10:00");
    const availability = {
      complete: true,
      observedAt: "2026-12-26T08:56+08:00",
      coverage: { start: "2026-12-26T08:00+08:00", end: second.end },
      busy: [],
    };
    const proposals = JSON.parse(
      execFileSync(process.execPath, [join(skill, "scripts", "place.mjs")], {
        cwd: skill,
        encoding: "utf8",
        input: JSON.stringify({
          timezone: first.timezone,
          now: "2026-12-26T08:57+08:00",
          availability: {
            calendar: availability,
            nativeTasks: availability,
            reservations: availability,
          },
          work: [
            {
              id: "approved-work",
              minutes: 1_500,
              minimumMinutes: 60,
              windows: [second, first].map(({ start, end }) => ({
                start,
                end,
              })),
            },
          ],
        }),
      }),
    );
    assert.equal(proposals.status, "proposed", JSON.stringify(proposals));
    const intent: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      task: { name: "track", listId, taskId },
      plan: proposals.placements[0].plan,
    };
    delete intent.actual;
    delete intent.record;
    const pending = await f.run(intent);
    assert(pending.receipt);
    const { digest } = pending.receipt;
    assert.equal(pending.clock?.grade, "planned");
    assert.deepEqual(pending.receipt.plan, {
      kind: "intervals",
      intervals: [first, second],
    });
    assert.equal(pending.effort?.plannedMinutes, 1_500);
    assert.deepEqual(
      pending.clock?.slots.map(({ interval }) => interval),
      [first, second],
    );

    const prepared = await f.run({
      ...nativeRequest(intent, digest, first),
      stage: "prepare",
      before: null,
    });
    assert(prepared.clock?.slots[0]?.binding);
    const continuation = prepared.clock?.slots[1];
    assert(continuation && "occurrenceId" in continuation);
    const created = await createContinuation(f, continuation.occurrenceId)();
    assert(created.taskId);
    const preparedContinuation = await f.run({
      ...nativeRequest(intent, digest, second, created.taskId, 1),
      stage: "prepare",
      before: null,
    });
    assert(
      preparedContinuation.clock?.slots[1]?.binding,
      JSON.stringify(preparedContinuation),
    );
    assert.deepEqual(
      preparedContinuation.clock?.slots.map((slot) => slot.taskId),
      [taskId, created.taskId],
    );
    assert.deepEqual(
      f.provider.tasks.map(({ status }) => status),
      ["needsAction", "needsAction"],
    );
    assert.deepEqual(
      f.provider.writes().map(({ method }) => method),
      ["POST"],
    );
  });

  test("adjacent measured intervals around midnight use one editable native slot", async (t) => {
    const f = await fixture(t);
    f.provider.tasks[0] = {
      ...originalTask,
      status: "completed",
      completed: completedAt,
      hidden: true,
    };
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: [
        {
          task_id: taskId,
          title: originalTask.title,
          notes,
          do_date: "2026-12-26",
          status: "completed",
        },
      ],
    });
    const interval = {
      ...localMorning("2026-12-26", "23:45", "23:55"),
      end: "2026-12-27T00:15+08:00",
    };
    const midnight = "2026-12-27T00:00+08:00";
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId },
      plan: {
        kind: "intervals",
        intervals: [localMorning("2026-12-26", "09:00", "10:00")],
      },
      actual: {
        kind: "measured",
        intervals: [
          {
            ...interval,
            end: midnight,
            evidence: { source: "timer", ref: "first" },
          },
          {
            ...interval,
            start: midnight,
            evidence: { source: "timer", ref: "second" },
          },
        ],
      },
    };
    delete intent.record;
    const pending = await f.run(intent);
    assert(pending.receipt);
    assert.equal(pending.effort?.measuredMinutes, 30);
    assert.equal(pending.effort?.plannedMinutes, 60);
    assert.deepEqual(pending.receipt.plan, intent.plan);
    assert.equal(pending.clock?.grade, "measured");
    assert.equal(pending.clock?.slots.length, 1);
    assert.deepEqual(pending.clock?.slots[0]?.interval, interval);
    const coordinates = nativeRequest(intent, pending.receipt.digest, interval);
    const prepared = await f.run({
      ...coordinates,
      stage: "prepare",
      before: null,
    });
    const binding = prepared.clock?.slots[0]?.binding;
    assert(binding);
    const witness = { ...coordinates, stage: "witness", binding };
    assert.equal((await f.run(witness)).outcome, "applied");
    const historical = await f.resume(intent);
    assert.equal(historical.clock?.slots[0]?.current, false);
    assert.equal(historical.task?.completedAt, completedAt);
    assert.equal(historical.task?.doDate, "2026-12-26");
    assert.deepEqual(f.provider.writes(), []);
  });

  test("an adjacent actual correction keeps both witnessed native identities", async (t) => {
    const f = await fixture(t);
    f.provider.tasks[0] = {
      ...originalTask,
      status: "completed",
      completed: completedAt,
    };
    const first = {
      ...localMorning("2026-12-26", "09:00", "10:00"),
      end: "2026-12-27T03:00+08:00",
    };
    const second = localMorning("2026-12-27", "03:00", "10:00");
    const trimmed = localMorning("2026-12-27", "03:00", "08:00");
    const actual = (...intervals: ClockRequest["interval"][]) => ({
      kind: "measured" as const,
      intervals: intervals.map((interval, index) => ({
        ...interval,
        evidence: { source: "timer" as const, ref: `timer-${index}` },
      })),
    });
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId },
      actual: actual(first, second),
    };
    delete intent.record;
    await mirrorModuleProvider(f);
    const original = await f.run(intent);
    const prior = original.clock?.slots[1];
    assert(original.receipt && prior && "occurrenceId" in prior);
    const { occurrenceId } = prior;
    assert.equal(original.effort?.measuredMinutes, 1_500);

    const continuation = "continuation";
    f.provider.tasks.push({
      ...originalTask,
      id: continuation,
      title: "Second spell",
      due: "2026-12-27T00:00:00.000Z",
      status: "completed",
      completed: completedAt,
    });
    await mirrorModuleProvider(f);
    await createFileTaskLifecycleStore({
      stateRoot: f.stateRoot,
      excludedRoots: [f.config.driveMount],
    }).withMutation((session) =>
      session.record({
        target: { kind: "module", key: "Y2S1/MH2100" },
        occurrenceId,
        source: { kind: "finish", id: occurrenceId },
        disposition: "completed",
        recordedAt: completedAt,
        evidenceRef: "observed-distinct-completed-occurrence",
        providers: [
          { canonical: { listId, taskId: continuation }, aliases: [] },
        ],
      }),
    );

    async function observe(
      request: ReturnType<typeof nativeRequest>,
      before: ClockRequest["interval"] | null,
    ) {
      const prepared = await f.run({ ...request, stage: "prepare", before });
      const binding = prepared.clock?.slots[request.slot]?.binding;
      assert(binding, JSON.stringify(prepared));
      return f.run({ ...request, stage: "witness", binding });
    }

    const originalDigest = original.receipt.digest;
    await observe(nativeRequest(intent, originalDigest, first), null);
    assert.equal(
      (
        await observe(
          nativeRequest(intent, originalDigest, second, continuation, 1),
          null,
        )
      ).outcome,
      "applied",
    );

    const corrected = await f.run({
      ...intent,
      supersedes: originalDigest,
      actual: actual(first, trimmed),
      clockCorrections: [{ before: second, after: trimmed }],
    });
    assert(corrected.receipt);
    assert.equal(corrected.issue?.code, "native-clock-pending");
    assert.deepEqual(
      corrected.clock?.slots.map(({ interval }) => interval),
      [first, trimmed],
    );
    assert.equal(corrected.clock?.slots[0]?.taskId, taskId);
    const retained = corrected.clock?.slots[1];
    assert(retained && "occurrenceId" in retained);
    assert.equal(retained.occurrenceId, occurrenceId);
    assert.equal(corrected.effort?.measuredMinutes, 1_380);
    const correctedDigest = corrected.receipt.digest;
    await observe(nativeRequest(intent, correctedDigest, first), first);
    assert.equal(
      (
        await observe(
          nativeRequest(intent, correctedDigest, trimmed, continuation, 1),
          second,
        )
      ).outcome,
      "applied",
    );

    const replay = await f.resume(intent);
    assert.equal(replay.outcome, "applied");
    assert.equal(replay.receipt?.digest, correctedDigest);
    assert.equal(replay.effort?.measuredMinutes, 1_380);
    assert.deepEqual(
      replay.clock?.slots.map(({ interval, taskId }) => ({ interval, taskId })),
      [
        { interval: first, taskId },
        { interval: trimmed, taskId: continuation },
      ],
    );
    assert.deepEqual(
      f.provider.tasks.map(({ status, completed, notes }) => ({
        status,
        completed,
        notes,
      })),
      [taskId, continuation].map(() => ({
        status: "completed",
        completed: completedAt,
        notes,
      })),
    );
    assert.deepEqual(f.provider.writes(), []);
  });

  test("a prepared duration-only placement reserves its proposed native interval", async (t) => {
    const f = await fixture(t);
    const secondId = "second-task";
    f.provider.tasks.push({ ...originalTask, id: secondId });
    await f.moduleWrite(moduleRegister, {
      list_id: listId,
      tasks: [taskId, secondId].map((id) => ({
        task_id: id,
        title: originalTask.title,
        notes,
        do_date: "2026-12-26",
        status: "open",
      })),
    });
    const intent: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      task: { name: "track", listId, taskId },
      plan: {
        kind: "minutes",
        date: "2026-12-26",
        minutes: 30,
        basis: "override",
      },
    };
    delete intent.actual;
    delete intent.record;
    const other: FinishIntent = {
      ...intent,
      activityId: "other",
      evidenceRef: "other",
      task: { name: "track", listId, taskId: secondId },
    };
    const first = await f.run(intent);
    const second = await f.run(other);
    assert(first.receipt && second.receipt);
    const interval = localMorning("2026-12-26", "09:00", "09:30");
    const firstRequest = nativeRequest(intent, first.receipt.digest, interval);
    const firstPrepared = await f.run({
      ...firstRequest,
      stage: "prepare",
      before: null,
    });
    const firstBinding = firstPrepared.clock?.slots[0]?.binding;
    assert(firstBinding);
    const secondRequest = nativeRequest(
      other,
      second.receipt.digest,
      interval,
      secondId,
    );
    assert.equal(
      (await f.run({ ...secondRequest, stage: "prepare", before: null })).issue
        ?.code,
      "native-clock-ambiguous",
    );
    const disjoint = await f.run({
      ...secondRequest,
      stage: "prepare",
      before: null,
      interval: localMorning("2026-12-26", "09:30", "10:00"),
    });
    assert(disjoint.clock?.slots[0]?.binding);
    assert.equal(
      (
        await f.run({
          ...firstRequest,
          stage: "witness",
          binding: firstBinding,
        })
      ).outcome,
      "applied",
    );
    assert.deepEqual(f.provider.writes(), []);
  });

  test("parked timed work in another session blocks native edits and continuations until corrected", async (t) => {
    const f = await fixture(t);
    const interval = localMorning("2026-12-26", "08:45", "09:00");
    const later = localMorning("2026-12-26", "09:30", "09:50");
    const intent: FinishIntent = {
      ...f.moduleIntent,
      task: { name: "track", listId, taskId },
      actual: {
        kind: "measured",
        intervals: [interval, later].map((value, index) => ({
          ...value,
          evidence: { source: "timer", ref: `timed-${index}` },
        })),
      },
    };
    delete intent.record;
    const pending = await f.run(intent);
    assert(pending.receipt);
    const secondSlot = pending.clock?.slots[1];
    assert(
      secondSlot && "occurrenceId" in secondSlot && secondSlot.occurrenceId,
    );
    const occurrence = {
      configPath: f.configPath,
      target: moduleTarget,
      listId,
      occurrenceId: secondSlot.occurrenceId,
    };
    const coordinates = nativeRequest(intent, pending.receipt.digest, interval);
    const prepare = { ...coordinates, stage: "prepare", before: null };
    const firstPrepare = await f.run(prepare);
    const binding = firstPrepare.clock?.slots[0]?.binding;
    assert(binding);

    const otherModule = "MH2101";
    const otherRoot = join(dirname(f.moduleRoot), otherModule);
    const otherDefinition = editModuleDefinition((definition) => ({
      ...definition,
      module: { ...definition.module, code: otherModule },
    }));
    await cp(f.moduleRoot, otherRoot, { recursive: true });
    await writeFile(join(otherRoot, definitionPath), otherDefinition);
    await writeFile(
      f.configPath,
      JSON.stringify({
        ...f.config,
        semesters: {
          Y2S1: {
            ...f.config.semesters.Y2S1,
            modules: ["MH2100", otherModule],
          },
        },
      }),
    );
    const forecast: FinishIntent = {
      ...f.moduleIntent,
      action: "plan",
      sessionId: "forecast",
      evidenceRef: "overlapping-forecast",
      plan: { kind: "intervals", intervals: [interval] },
    };
    delete forecast.actual;
    delete forecast.record;
    delete forecast.task;
    assert.equal((await f.run(forecast)).outcome, "applied");
    assert.equal(await isConfiguredFinishContinuation(occurrence), true);

    const parked: FinishIntent = {
      ...f.moduleIntent,
      target: { ...moduleTarget, module: otherModule },
      definitionSha256: sha256(otherDefinition),
      sessionId: "parked-session",
      activityId: "parked-work",
      evidenceRef: "different-work",
      record: { ...f.moduleRecord, status: "parked" },
      actual: {
        kind: "estimated",
        basis: {
          source: "retrospective",
          ref: "parked-evidence",
          intervals: [localMorning("2026-12-26", "08:50", "09:10")],
        },
      },
    };
    delete parked.task;
    const saved = await f.run(parked);
    assert.equal(saved.outcome, "applied");
    assert(saved.receipt);
    const read = await f.resume(intent);
    assert.equal(read.globalEffortDetails?.ambiguities, 2);
    assert.equal(read.clock?.limitation, "ambiguous-intervals");
    assert.deepEqual(read.clock?.slots, []);
    assert.equal(await isConfiguredFinishContinuation(occurrence), false);
    assert.equal((await f.run(prepare)).issue?.code, "native-clock-ambiguous");
    const witness = { ...coordinates, stage: "witness", binding };
    assert.equal((await f.run(witness)).issue?.code, "native-clock-ambiguous");

    const resolved = await f.run({
      ...parked,
      supersedes: saved.receipt.digest,
      actual: { kind: "unknown" },
    });
    assert.equal(resolved.outcome, "applied");
    assert.equal(await isConfiguredFinishContinuation(occurrence), true);
    assert.equal((await f.run(witness)).clock?.slots[0]?.current, true);
    assert.deepEqual(f.provider.writes(), []);
  });

  test("configured Finish refuses unsupported ledger versions without writes", async (t) => {
    const f = await fixture(t);
    const planned = await f.run(f.moduleIntent);
    assert.equal(planned.issue?.code, "native-clock-pending");
    const ledger = join(f.stateRoot, "finish-journal", "ledger.sqlite");
    for (const [version, table] of [
      [2, "task_timing_handoffs"],
      [1, "native_clock"],
    ] as const) {
      const database = new DatabaseSync(ledger);
      try {
        database.exec(`DROP TABLE ${table}; PRAGMA user_version=${version};`);
      } finally {
        database.close();
      }
      const before = await readFile(ledger);
      const inspected = await f.run({
        action: "inspect",
        target: moduleTarget,
      });
      assert.equal(inspected.issue?.code, "finish-journal-unavailable");
      assert.equal(
        (await f.resume()).issue?.code,
        "finish-journal-unavailable",
      );
      assert.deepEqual(await readFile(ledger), before);
      assert.equal(f.provider.writes().length, 1);
    }
  });
});

// Date.now is process-wide. Keep its mock outside the concurrent suite.
test("configured planning learns from prior explicit interval plans", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-27T12:00:00Z"));
  const f = await fixture(t);
  const {
    actual: _actual,
    record: _record,
    task: _task,
    ...base
  } = f.moduleIntent;
  for (const [index, end] of ["10:15", "10:20", "10:30", "10:40"].entries()) {
    const date = `2026-12-${20 + index}`;
    const saved = await f.run({
      ...base,
      action: "plan",
      sessionId: `prior:${index}`,
      evidenceRef: `planned:${index}`,
      date,
      plan: {
        kind: "intervals",
        intervals: [localMorning(date, "09:00", end)],
      },
    });
    assert.equal(saved.outcome, "applied");
  }
  for (const [index, date] of ["2026-12-24", "2026-12-25"].entries()) {
    assert.equal(
      (
        await f.run({
          ...base,
          action: "plan",
          sessionId: `prior-default:${index}`,
          evidenceRef: `prior-default:${index}`,
          date,
          workload: 2,
        })
      ).outcome,
      "applied",
    );
  }
  assert.equal(
    (
      await f.run({
        ...base,
        action: "plan",
        sessionId: "intent-for-future-day",
        evidenceRef: "intent-for-future-day",
        date: "2026-12-23",
        workload: 2,
        plan: {
          kind: "intervals",
          intervals: [localMorning("2026-12-29", "09:00", "13:00")],
        },
      })
    ).outcome,
    "applied",
  );
  const larger = await f.run({
    ...base,
    action: "plan",
    sessionId: "larger-unit",
    evidenceRef: "larger-unit",
    workload: 4,
  });
  assert.deepEqual(larger.receipt?.plan, {
    kind: "minutes",
    date: base.date,
    minutes: 180,
    basis: "workload",
  });
  const from = "2026-12-26T00:00:00Z";
  const through = "2026-12-30T00:00:00Z";
  const query = {
    action: "inspect",
    target: moduleTarget,
    forecast: {
      horizon: { start: from, end: through },
      estimate: { date: base.date, kind: base.kind, workload: 2 },
    },
  };
  const definition = JSON.stringify({
    contract_version: 4,
    project: {
      key: "synthetic",
      folder: "Example Project",
      title: "Example",
      status: "active",
    },
    profile: "generic",
    evidence: { identity: "owner-supplied", confirmation: "confirmed" },
  });
  await f.projectWrite(projectDefinition, definition);
  const other = await f.run({
    ...base,
    action: "plan",
    target: researchTarget,
    definitionSha256: sha256(definition),
    evidenceRef: "other-private-evidence",
    title: "other-private-title",
    activityId: "other-private-activity",
    task: {
      name: "create",
      listId: "other-private-list",
      sourceOccurrenceId: "other-private-occurrence",
      title: "other-private-title",
      doDate: "2026-12-29",
    },
    plan: {
      kind: "intervals",
      intervals: [
        localMorning("2026-12-29", "12:30", "14:00"),
        localMorning("2026-12-29", "14:00", "14:15"),
      ],
    },
  });
  assert.equal(other.outcome, "pending", JSON.stringify(other));
  assert.equal(other.receipt?.phase, "prepared");
  const ledger = join(f.stateRoot, "finish-journal", "ledger.sqlite");
  const register = join(f.moduleRoot, moduleRegister);
  const before = await Promise.all([readFile(ledger), readFile(register)]);
  const viewed = await f.run(query);
  assert.equal(viewed.outcome, "inspected");
  assert.deepEqual(viewed.forecast?.reservations.busy, [
    {
      start: "2026-12-29T01:00:00.000Z",
      end: "2026-12-29T06:15:00.000Z",
    },
  ]);
  assert.equal(viewed.forecast?.reservations.complete, true);
  assert.deepEqual(
    viewed.forecast?.reservations.coverage,
    query.forecast.horizon,
  );
  assert.equal(JSON.stringify(viewed).includes("other-private-"), false);
  assert.deepEqual(
    await Promise.all([readFile(ledger), readFile(register)]),
    before,
  );
  assert.deepEqual(f.provider.writes(), []);
  const forecast = await f.run({
    ...base,
    action: "plan",
    workload: 2,
    task: {
      name: "create",
      listId,
      sourceOccurrenceId: "next-lesson",
      title: "Next lesson",
      doDate: base.date,
    },
  });
  assert.equal(forecast.outcome, "pending");
  assert.deepEqual(forecast.receipt?.plan, {
    kind: "minutes",
    date: base.date,
    minutes: 85,
    basis: "history",
  });
  assert.deepEqual(viewed.forecast?.estimate, forecast.receipt?.plan);
  const slot = forecast.clock?.slots[0];
  assert(slot && "minutes" in slot);
  assert.equal(slot.minutes, 85);

  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const nextDay = new Date(Date.now() + 172_800_000).toISOString().slice(0, 10);
  for (const [date, basis] of [
    ["2026-12-23", "default"],
    [tomorrow, "override"],
  ] as const) {
    assert.equal(
      (
        await f.run({
          ...base,
          action: "plan",
          evidenceRef: `forecast-sample:${basis}`,
          activityId: `forecast-sample:${basis}`,
          date,
          kind: "tutorial",
          plan: {
            kind: "intervals",
            intervals: [localMorning(date, "15:00", "19:00")],
            basis,
          },
        })
      ).outcome,
      "applied",
    );
  }
  const fresh = await f.run({
    ...query,
    forecast: {
      ...query.forecast,
      estimate: { date: nextDay, kind: "tutorial" },
    },
  });
  assert.deepEqual(fresh.forecast?.estimate, {
    kind: "minutes",
    date: nextDay,
    minutes: 60,
    basis: "default",
  });
});

test("verified historical work preserves an unknown original plan and still requires an actual native witness", async (t) => {
  const f = await fixture(t);
  const { record: _record, ...base } = f.moduleIntent;
  const interval = localMorning(base.date, "10:00", "10:40");
  const intent = {
    ...base,
    plan: { kind: "historical-unknown" },
    task: { name: "track", listId, taskId },
    actual: {
      kind: "measured",
      intervals: [
        { ...interval, evidence: { source: "timer", ref: "timer:prior" } },
      ],
    },
  } satisfies FinishIntent;
  for (const invalid of [
    { ...intent, action: "plan", actual: undefined },
    { ...intent, date: "2026-12-24" },
    { ...intent, actual: { kind: "unknown" } },
    { ...intent, task: { name: "complete", listId, taskId } },
  ])
    await assert.rejects(f.run(invalid), /Invalid Finish request at plan/u);

  const open = await f.run(intent);
  assert.equal(open.issue?.code, "historical-task-completion-unverified");
  assert.equal(open.receipt?.phase, "prepared");

  f.provider.tasks[0] = {
    ...originalTask,
    status: "completed",
    completed: completedAt,
    hidden: true,
  };
  await f.moduleWrite(moduleRegister, {
    list_id: listId,
    tasks: [
      {
        task_id: taskId,
        title: originalTask.title,
        notes,
        do_date: base.date,
        status: "completed",
      },
    ],
  });
  f.provider.available = false;
  assert.equal((await f.resume(intent)).outcome, "pending");
  const readBefore = await f.run({ action: "inspect", target: moduleTarget });
  assert.equal(readBefore.effort?.measuredMinutes, 0);
  assert.equal(readBefore.effort?.plannedMinutes, 0);
  f.provider.available = true;

  const settled = await f.resume(intent);
  assert.equal(settled.issue?.code, "native-clock-pending");
  assert.equal(settled.receipt?.phase, "done");
  assert.equal(settled.effort?.plannedMinutes, 0);
  assert.equal(settled.effort?.measuredMinutes, 40);
  assert.deepEqual(settled.receipt?.plan, { kind: "historical-unknown" });
  assert.equal(settled.clock?.grade, "measured");
  assert.equal(settled.task?.completedAt, completedAt);
  assert(settled.receipt);

  const request = nativeRequest(intent, settled.receipt.digest, interval);
  const prepared = await f.run({ ...request, stage: "prepare", before: null });
  const binding = prepared.clock?.slots[0]?.binding;
  assert(binding);
  assert.equal(
    (await f.run({ ...request, stage: "witness", binding })).outcome,
    "applied",
  );
  const readAfter = await f.run({ action: "inspect", target: moduleTarget });
  assert.equal(readAfter.effort?.plannedMinutes, 0);
  assert.equal(readAfter.effort?.measuredMinutes, 40);
  assert.equal(readAfter.recent?.[0]?.clock?.grade, "measured");
  assert.equal(readAfter.recent?.[0]?.clock?.state, "witnessed");
  assert.deepEqual(readAfter.recent?.[0]?.plan, { kind: "historical-unknown" });
  assert(!JSON.stringify(readAfter).includes("owner:original-unavailable"));
  assert.equal((await f.resume(intent)).task?.completedAt, completedAt);
  assert.deepEqual(f.provider.writes(), []);
});

test("historical correction removes only the inherited synthetic placeholder", async (t) => {
  const f = await fixture(t);
  const { record: _record, ...base } = f.moduleIntent;
  const intent = {
    ...base,
    task: { name: "track", listId, taskId },
    actual: {
      kind: "estimated",
      basis: {
        source: "retrospective",
        ref: "reviewed:prior",
        intervals: [localMorning(base.date, "10:00", "10:30")],
      },
    },
  } satisfies FinishIntent;
  const original = await f.run(intent);
  assert.equal(original.effort?.plannedMinutes, 0);
  assert.equal(original.receipt?.plan, undefined);
  assert(original.receipt);
  const ledger = new DatabaseSync(
    join(f.stateRoot, "finish-journal", "ledger.sqlite"),
  );
  try {
    assert.equal(
      ledger.prepare("UPDATE revisions SET plan = ? WHERE digest = ?").run(
        JSON.stringify({
          kind: "minutes",
          date: base.date,
          minutes: 90,
          basis: "default",
        }),
        original.receipt.digest,
      ).changes,
      1,
    );
  } finally {
    ledger.close();
  }
  const split = {
    ...intent,
    sessionId: "another-origin",
    evidenceRef: "another-spell",
    actual: {
      kind: "estimated",
      basis: {
        source: "retrospective",
        ref: "reviewed:other-spell",
        intervals: [localMorning(base.date, "11:00", "11:15")],
      },
    },
  } satisfies FinishIntent;
  const splitReceipt = await f.run(split);
  assert.equal(splitReceipt.globalEffort?.plannedMinutes, 90);
  assert(splitReceipt.receipt);
  f.provider.tasks[0] = {
    ...originalTask,
    status: "completed",
    completed: completedAt,
  };
  await f.moduleWrite(moduleRegister, {
    list_id: listId,
    tasks: [
      {
        task_id: taskId,
        title: originalTask.title,
        notes,
        status: "completed",
        do_date: base.date,
      },
    ],
  });
  const historical = {
    ...intent,
    supersedes: original.receipt.digest,
    plan: { kind: "historical-unknown" },
  } satisfies FinishIntent;
  const corrected = await f.run(historical);
  assert.equal(corrected.globalEffort?.plannedMinutes, 0);
  assert.equal(corrected.globalEffort?.estimatedMinutes, 45);
  assert.equal(corrected.task?.completedAt, completedAt);
  const inspection = await f.run({ action: "inspect", target: moduleTarget });
  assert(corrected.receipt);
  assert.deepEqual(
    inspection.recent?.map(({ sessionId, activityId, digest, plan }) => ({
      sessionId,
      activityId,
      digest,
      plan,
    })),
    [
      {
        sessionId: intent.sessionId,
        activityId: intent.activityId,
        digest: corrected.receipt.digest,
        plan: { kind: "historical-unknown" },
      },
      {
        sessionId: split.sessionId,
        activityId: split.activityId,
        digest: splitReceipt.receipt.digest,
        plan: { kind: "historical-unknown" },
      },
    ],
  );
  const ownerPlan = await f.run({
    ...intent,
    supersedes: corrected.receipt.digest,
    plan: { kind: "minutes", date: base.date, minutes: 60, basis: "override" },
  });
  assert.equal(ownerPlan.globalEffort?.plannedMinutes, 60);
  assert(ownerPlan.receipt);
  const refused = await f.run({
    ...historical,
    supersedes: ownerPlan.receipt.digest,
  });
  assert.equal(refused.issue?.code, "finish-intent-conflict");
  assert.equal(
    (await f.run({ action: "inspect", target: moduleTarget })).effort
      ?.plannedMinutes,
    60,
  );
  assert.deepEqual(f.provider.writes(), []);
});
