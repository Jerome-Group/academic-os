import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import {
  readFinalPapers,
  selectFinalPaper,
  classifyFinalTask,
} from "../../src/learning-materials/final-papers.js";
import { taskRegisterPath } from "../../src/contract/task-register.js";
import { GoogleUserRequester } from "../../src/google-user-requester.js";
import { createMcpDispatcher } from "../../src/operations/dispatch-mcp-message.js";
import {
  createConfiguredOperationsTools,
  OPERATIONS_SERVER_INFO,
} from "../../src/operations/run-operations-server.js";

import { writeTaskModuleDefinition } from "../fixtures/task-register.js";

async function finalStudyFixture(t: TestContext) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "aos-final-study-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const module = "XX1234";
  const moduleRoot = join(driveMount, "Semester", module);
  const paperTitle = `${module} 21/22 Final`;
  const finals = "30 Assessments/40 Finals";
  const stem = `${finals}/XX1234_XX4321_Final_2021-2022`;
  const questions = `${stem}_Questions.pdf`;
  const solutions = `${stem}_Solutions.pdf`;
  const later = `${finals}/XX1234_Final_2023-2024_Questions.pdf`;
  const register = join(moduleRoot, taskRegisterPath);
  const records = join(moduleRoot, "70 Learning/40 Past Papers/records");
  const grading = join(records, "0001-full-attempt.md");
  await mkdir(stateRoot, { mode: 0o700 });
  await mkdir(join(moduleRoot, "00 Module Admin"), { recursive: true });
  await writeTaskModuleDefinition(moduleRoot, "XX1234");
  await mkdir(join(moduleRoot, finals), { recursive: true });
  await writeFile(join(moduleRoot, questions), "Synthetic questions");
  await writeFile(join(moduleRoot, solutions), "Synthetic solutions");
  await writeFile(join(moduleRoot, later), "Synthetic later questions");
  await writeFile(
    register,
    JSON.stringify({
      list_id: "module-list",
      tasks: [
        {
          task_id: "legacy",
          title: paperTitle,
          status: "open",
          notes: "Prior grading notes.",
        },
        {
          task_id: "same-id",
          title: paperTitle,
          status: "open",
          provenance: { source: "Prior session plan" },
        },
        { task_id: "removed-id", title: "XX1234 23/24 Final", status: "open" },
      ],
    }),
  );
  const config = join(root, "config.json");
  await writeFile(
    config,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Semester", status: "active", modules: ["XX1234"] },
      },
      tasks: {
        credentials: {
          scheduledRead: join(root, "fake-read.json"),
          interactiveWrite: join(root, "fake-write.json"),
        },
      },
    }),
  );
  const provider = join(root, "provider.json");
  const providerTasks = [
    {
      id: "legacy",
      title: paperTitle,
      status: "needsAction",
      notes: "Prior grading notes.",
    },
    {
      id: "same-id",
      title: "XX4321 21/22 Final Review",
      status: "needsAction",
      due: "2026-08-21T00:00:00.000Z",
    },
    { id: "new-id", title: "XX1234 23/24 Final Review", status: "needsAction" },
    {
      id: "open-attempt",
      title: "XX1234 22/23 Final",
      status: "needsAction",
      notes: "Keep this note.",
    },
  ];
  const switchPaper = `${finals}/XX1234_Final_2022-2023_Questions.pdf`;
  await writeFile(join(moduleRoot, switchPaper), "Synthetic switch questions");
  await writeFile(
    provider,
    JSON.stringify({
      lists: [{ id: "module-list", title: "XX1234" }],
      tasks: { "module-list": providerTasks },
    }),
  );
  process.env.ACADEMIC_OS_FAKE_TASKS_STATE = provider;
  t.after(() => {
    delete process.env.ACADEMIC_OS_FAKE_TASKS_STATE;
  });
  await import("../support/fake-tasks-preload.js");
  const dispatch = createMcpDispatcher({
    tools: await createConfiguredOperationsTools(config),
    serverInfo: OPERATIONS_SERVER_INFO,
  });
  const call = async (
    name: string,
    args: Record<string, string> = {},
    failed = false,
  ) => {
    const reply = await dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments:
          name === "academic_finish"
            ? args
            : { semester: "Y2S1", module: "XX1234", ...args },
      },
    });
    assert.ok(reply?.result, JSON.stringify(reply));
    const result = reply.result as {
      isError: boolean;
      content: [{ text: string }];
    };
    assert.equal(result.isError, failed, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const inspect = (request: string) =>
    call("tasks_final_study", { action: "inspect", request });
  const finish = (task_id: string, request: string, failed = false) =>
    call(
      "tasks_final_study",
      { action: "complete-review", request, task_id },
      failed,
    );
  const writes = async () => {
    const state = JSON.parse(await readFile(provider, "utf8"));
    return state.requests
      .filter(({ method }: { method: string }) => method !== "GET")
      .map(({ url, body }: { url: string; body: unknown }) => [
        url.split("/").at(-1),
        body,
      ]);
  };
  const status = async () => JSON.parse(await readFile(register, "utf8")).tasks;
  const recordReview = async (
    number: string,
    taskId: string,
    file: string,
    kind = "session",
    evidence = "reviewed",
  ) => {
    await writeFile(
      join(records, `${number}-final-review.md`),
      [
        "---",
        `kind: ${kind}`,
        "status: complete",
        "mode: final-review",
        ...(evidence ? [`study_evidence: ${evidence}`] : []),
        `task_id: ${taskId}`,
        "sources:",
        `  - file: ${file}`,
        "    locator: Question 1",
        "---",
        "Synthetic review coverage.",
        "",
      ].join("\n"),
    );
  };
  const renameOnProvider = async (taskId: string, title: string) => {
    const state = JSON.parse(await readFile(provider, "utf8"));
    const task = state.tasks["module-list"].find(
      ({ id }: { id: string }) => id === taskId,
    );
    assert.ok(task);
    task.title = title;
    await writeFile(provider, JSON.stringify(state));
  };

  return {
    root,
    moduleRoot,
    finals,
    questions,
    paperTitle,
    solutions,
    later,
    register,
    records,
    grading,
    provider,
    switchPaper,
    call,
    inspect,
    finish,
    writes,
    status,
    recordReview,
    renameOnProvider,
  };
}

test("configured Final Study projects only the current exact Attempt Task binding", async (t) => {
  const { records, questions, paperTitle, inspect, writes, renameOnProvider } =
    await finalStudyFixture(t);
  await mkdir(records, { recursive: true });
  const path = join(records, "0101-practice.md");
  const closeout = [
    "---",
    `target: ${paperTitle}`,
    "kind: session",
    "mode: final-attempt",
    "status: complete",
    "study_evidence: attempted",
    "task_id: legacy",
  ].join("\n");
  for (const { listId, matched } of [
    { listId: "foreign-list", matched: false },
    { listId: "module-list", matched: true },
    { listId: "module-list", matched: false },
  ]) {
    await writeFile(
      path,
      `${closeout}\ntask_list_id: ${listId}\nsources:\n  - file: ${questions}\n---\nSynthetic attempt record.\n`,
    );
    const { entry } = await inspect(questions);
    assert.equal(entry.attempted, true);
    assert.equal(entry.covered, true);
    assert.equal(entry.attemptTaskCompleted, false);
    assert.equal(entry.studyRecords.length, 1);
    const [record] = entry.studyRecords;
    assert.equal(record.taskId, matched ? "legacy" : undefined);
    assert.equal(record.taskListId, matched ? listId : undefined);
    if (matched) await renameOnProvider("legacy", `${paperTitle} Review`);
  }
  assert.deepEqual(await writes(), []);
});

test("configured final study requires a bound replacement of review evidence", async (t) => {
  const {
    records,
    questions,
    later,
    call,
    inspect,
    writes,
    recordReview,
    paperTitle,
  } = await finalStudyFixture(t);
  await mkdir(records, { recursive: true });
  await recordReview("0002", "same-id", questions);
  await recordReview("0003", "new-id", later);
  const request = `review ${questions}`;
  const replacement = join(records, "0007-replacement.md");
  const prior = join(records, "0002-final-review.md");
  const original = await readFile(prior, "utf8");
  const betaRequest = `review ${later}`;
  const betaBefore = (await inspect(betaRequest)).entry;
  assert.deepEqual(await writes(), []);
  const switchArgs = {
    action: "switch",
    request: questions,
    task_id: "same-id",
  };
  const reviewRecord = {
    path: "70 Learning/40 Past Papers/records/0002-final-review.md",
    taskId: "same-id",
  };
  const append = (fields: string) =>
    writeFile(replacement, `---\nsupersedes: '0002'\n${fields}---\n`);
  for (const fields of [
    "",
    "mode: final-review\n",
    `sources:\n  - file: ${questions}\n`,
    `target: ${paperTitle}\nmode: final-review\n`,
  ]) {
    await append(fields);
    for (const args of [
      { action: "inspect", request },
      { action: "complete-review", request, task_id: "same-id" },
      switchArgs,
    ]) {
      const result = await call("tasks_final_study", args, true);
      assert.equal(result.failure.code, "ambiguous-target");
      assert.match(result.failure.message, /numeric replacement/u);
    }
    assert.deepEqual((await inspect(betaRequest)).entry, betaBefore);
  }
  for (const fields of [
    `mode: tutorial\nsources:\n  - file: ${questions}\n`,
    `mode: final-review\nsources:\n  - file: ${later}\n`,
  ]) {
    await append(fields);
    const entry = (await inspect(request)).entry;
    assert.deepEqual(entry.reviewRecords, [reviewRecord]);
    const denied = await call("tasks_final_study", switchArgs, true);
    assert.match(
      denied.failure.message,
      /Finished work keeps its existing mode/u,
    );
  }
  await writeFile(
    replacement,
    original.replace("---\n", "---\nsupersedes: '0002'\n"),
  );
  const corrected = (await inspect(request)).entry;
  assert.deepEqual(corrected.reviewRecords, [
    {
      ...reviewRecord,
      path: "70 Learning/40 Past Papers/records/0007-replacement.md",
    },
  ]);
  assert.equal(await readFile(prior, "utf8"), original);
  assert.deepEqual(await writes(), []);
});

test("configured final study preserves a legacy attempt and reconciles renamed and recreated reviews", async (t) => {
  const {
    root,
    moduleRoot,
    finals,
    questions,
    solutions,
    later,
    register,
    records,
    grading,
    provider,
    switchPaper,
    call,
    inspect,
    finish,
    writes,
    status,
    recordReview,
    renameOnProvider,
  } = await finalStudyFixture(t);
  const firstReview = await inspect("review XX1234 21/22");
  assert.equal(firstReview.mode, "review");
  assert.deepEqual(firstReview.entry.reviewRecords, []);
  assert.equal(firstReview.entry.reviewed, false);

  await t.test(
    "discovers legacy final editions only from exact Source Map evidence",
    async (t) => {
      const map = join(moduleRoot, moduleControlPaths.sourceMap);
      const code = "XX1234";
      const alias = "XX4321";
      const mixedAlias = "Xx4321";
      const priorTitle = `${code} 24/25 Final`;
      const jointTitle = `${code} 19/20 ${mixedAlias} Final`;
      const plainTitle = `${code} 20/21 Final`;
      const makeupTitle = `${code} 25/26 Makeup Final`;
      const old = `${finals}/${code}_${alias}_Final_2025_Questions.pdf`;
      const newer = `${finals}/${code}_Final_2025_Makeup_Questions.pdf`;
      const collision = `${finals}/${code}_Final_2024-2025_Questions.pdf`;
      const foreign = `${finals}/XX9876_Final_2025_Questions.pdf`;
      const delimited = `${finals}/${code}_Final_2019_2020_${mixedAlias}_Questions.pdf`;
      const plainRange = `${finals}/${code}_Final_2020_2021_Questions.pdf`;
      const oldSolutions = old.replace("_Questions.pdf", "_Solutions.pdf");
      t.after(async () => {
        for (const path of [
          old,
          oldSolutions,
          newer,
          collision,
          foreign,
          delimited,
          plainRange,
        ]) {
          await rm(join(moduleRoot, path), { force: true });
        }
        await rm(map, { force: true });
      });
      const source = (questions: string, academic_year: string) => ({
        questions,
        academic_year,
      });
      const writeMap = (...sources: ReturnType<typeof source>[]) =>
        writeFile(map, JSON.stringify({ units: [], finals: sources }));
      const refuse = async (request: string, code: string) => {
        const result = await call(
          "tasks_final_study",
          { action: "inspect", request },
          true,
        );
        assert.equal(result.failure.code, code);
      };
      await writeFile(map, "invalid Source Map");
      await refuse(questions, "invalid-target");
      await writeFile(join(moduleRoot, foreign), "Other Module questions");
      await writeFile(
        map,
        JSON.stringify({
          units: [],
          finals: [{ ...source(questions, "2021-2022"), semester: 2 }],
        }),
      );
      assert.equal(
        (await inspect(code + " 2022")).sources.questions.file,
        questions,
      );
      await rm(map);
      assert.equal(
        (await inspect(`${code} 21/22`)).sources.questions.file,
        questions,
      );

      await writeFile(join(moduleRoot, old), "Synthetic older questions");
      await writeFile(
        join(moduleRoot, oldSolutions),
        "Synthetic older solutions",
      );
      await writeFile(join(moduleRoot, newer), "Synthetic makeup questions");
      await refuse(priorTitle, "missing-target");
      await refuse(old, "missing-target");
      await writeFile(join(moduleRoot, delimited), "Synthetic joint edition");
      await writeFile(
        join(moduleRoot, plainRange),
        "Synthetic underscore edition",
      );
      await refuse(jointTitle, "missing-target");
      await refuse(plainTitle, "missing-target");

      const olderEdition = source(old, "2024-2025");
      const newerEdition = source(newer, "2025-2026");
      await writeMap(
        olderEdition,
        newerEdition,
        source(foreign, "2024-2025"),
        source(delimited, "2019-2020"),
        source(plainRange, "2020-2021"),
      );
      assert.equal(
        (await inspect(jointTitle)).sources.questions.file,
        delimited,
      );
      assert.equal(
        (await inspect(plainTitle)).sources.questions.file,
        plainRange,
      );
      const older = await inspect(`review ${alias} 2024/2025 Final`);
      assert.equal(older.paper, "XX1234 2025 Final (XX4321)");
      assert.equal(older.sources.questions.file, old);
      assert.equal(older.sources.solutions.file, oldSolutions);
      const makeup = await inspect(makeupTitle);
      assert.equal(makeup.paper, "XX1234 2025 Makeup Final");
      assert.equal(makeup.sources.questions.file, newer);
      assert.equal(makeup.sources.solutions, null);
      assert.equal((await inspect(old)).sources.questions.file, old);
      await refuse(`${code} 24/25 Makeup Final`, "missing-target");
      await refuse(`${alias} 25/26 Final`, "missing-target");
      await refuse(foreign, "missing-target");

      await writeFile(
        join(moduleRoot, collision),
        "Different questions for the same edition",
      );
      await refuse(priorTitle, "ambiguous-target");
      assert.equal(
        (await inspect(collision)).sources.questions.file,
        collision,
      );
      assert.equal((await inspect(old)).sources.questions.file, old);

      const prior = `${finals}/XX1234_Final_2022_XX4321_Questions.pdf`;
      const current = `${finals}/XX1234_Final_2022_Questions.pdf`;
      t.after(async () => {
        await rm(join(moduleRoot, prior), { force: true });
        await rm(join(moduleRoot, current), { force: true });
      });
      await writeFile(join(moduleRoot, prior), "Prior code, April");
      await writeFile(join(moduleRoot, current), "Current code, November");
      await writeMap(source(prior, "2021-2022"), source(current, "2022-2023"));
      assert.equal(
        (await inspect("XX1234 2022 Final")).sources.questions.file,
        current,
      );
      const tagged = await inspect("XX1234 2022 Final (XX4321) Review");
      assert.equal(tagged.sources.questions.file, prior);
      assert.equal(tagged.mode, "review");
      const catalog = await readFinalPapers(moduleRoot, code);
      const cited = selectFinalPaper(catalog, code + " 2022 Final", [
        prior,
      ]).paper;
      assert.equal(cited?.questions, prior);
      assert.ok(cited);
      assert.equal(
        classifyFinalTask(catalog, cited, code + " 2022 Final", prior).match,
        "matched",
      );
      assert.equal(
        selectFinalPaper(catalog, code + " 21/22 Makeup", [prior]).paper,
        undefined,
      );
      assert.equal(
        (await inspect("XX4321 2022 Final")).sources.questions.file,
        prior,
      );
      await refuse("XX1234 2022 Final (XX9876)", "missing-target");
      await writeMap(olderEdition, source(old, "2025-2026"));
      await refuse(old, "invalid-target");
      await writeMap(olderEdition, olderEdition);
      await refuse(old, "invalid-target");
      assert.deepEqual(await writes(), []);
    },
  );

  await mkdir(dirname(records), { recursive: true });
  await symlink(join(root, "missing-history"), records);
  const redirected = await call(
    "tasks_final_study",
    { request: "review XX1234 21/22", action: "inspect" },
    true,
  );
  assert.equal(redirected.failure.code, "invalid-target");
  assert.match(redirected.failure.message, /Past-paper records/u);
  await rm(records);
  await mkdir(records);
  await writeFile(grading, "Legacy attempt and feedback: 64/100.\n");

  const legacy = await inspect("XX1234 21/22 Final");
  assert.equal(legacy.mode, "attempt");
  assert.equal(legacy.sources.questions.file, questions);
  assert.equal(legacy.sources.solutions.file, solutions);
  assert.equal(legacy.entry.covered, false);
  assert.deepEqual(
    legacy.entry.tasks.map(({ taskId }: { taskId: string }) => taskId),
    ["legacy", "same-id"],
  );
  const completion = await call("tasks_complete", { task_id: "legacy" }, true);
  assert.equal(completion.taskId, "legacy");
  assert.equal(completion.outcome, "pending");

  const renamed = await inspect("review XX4321 21/22");
  assert.deepEqual(renamed.sources, legacy.sources);
  assert.equal(renamed.paper, legacy.paper);
  assert.equal(renamed.entry.attemptTaskCompleted, true);
  assert.equal(renamed.entry.reviewed, false);
  assert.equal(renamed.entry.covered, false);
  await recordReview("0001", "legacy", questions, "session", "");
  const ambiguous = (await inspect(`review ${questions}`)).entry;
  assert.equal(ambiguous.covered, false);
  assert.equal(ambiguous.studyRecords[0].studyEvidence, "unknown");
  assert.equal(ambiguous.tasks[0].mode, "attempt");
  assert.equal(
    (await finish("legacy", "review XX1234 21/22", true)).failure.code,
    "invalid-target",
  );
  assert.equal(
    (await finish("same-id", "review XX1234 21/22", true)).failure.code,
    "missing-target",
  );
  await recordReview("0004", "same-id", questions, "grading");
  assert.equal(
    (await finish("same-id", "review XX1234 21/22", true)).failure.code,
    "missing-target",
  );
  assert.deepEqual(await writes(), [["legacy", { status: "completed" }]]);
  await recordReview("0002", "same-id", questions);
  await t.test(
    "rejects incompatible switch and completion timing before any mutation",
    async () => {
      const priorRegister = await readFile(register, "utf8");
      const priorProvider = await readFile(provider, "utf8");
      for (const [action, invalid] of [
        [
          "complete-review",
          {
            plan: {
              kind: "minutes",
              date: "2026-08-21",
              minutes: 25,
              basis: "override",
            },
          },
        ],
        ["complete-review", { workload: 1 }],
        ["switch", { actual: { kind: "unknown" } }],
        ["switch", { workload: 1 }],
      ] as const) {
        const refused = await call(
          "tasks_final_study",
          {
            action,
            request: "review XX1234 21/22",
            task_id: "same-id",
            timing_json: JSON.stringify(invalid),
          },
          true,
        );
        assert.equal(await readFile(provider, "utf8"), priorProvider);
        assert.equal(await readFile(register, "utf8"), priorRegister);
        assert.equal(refused.failure.code, "invalid-arguments");
      }
    },
  );
  const first = await finish("same-id", "review XX1234 21/22", true);
  assert.equal(first.taskId, "same-id");
  assert.equal(first.outcome, "pending");
  assert.equal(first.operation.code, "native-clock-pending");
  const firstEntry = (await inspect("review XX1234 21/22")).entry;
  assert.equal(firstEntry.assessment, questions);
  assert.equal(firstEntry.covered, true);
  assert.equal(firstEntry.reviewed, true);
  assert.equal(firstEntry.attemptTaskCompleted, true);
  const repeated = await finish("same-id", "XX1234 21/22 Final Review", true);
  assert.equal(
    repeated.operation.timing.receipt.digest,
    first.operation.timing.receipt.digest,
  );

  const recreated = await inspect("XX1234 23/24 Final Review");
  assert.equal(recreated.sources.questions.file, later);
  assert.equal(recreated.sources.solutions, null);
  assert.equal(recreated.entry.covered, false);
  assert.equal(
    (await finish("removed-id", "review XX1234 23/24", true)).failure.code,
    "invalid-target",
  );
  await recordReview("0003", "new-id", later);
  const fresh = await finish("new-id", "review XX1234 23/24", true);
  assert.equal(fresh.taskId, "new-id");
  assert.equal(fresh.outcome, "pending");
  const freshEntry = (await inspect("review XX1234 23/24")).entry;
  assert.equal(freshEntry.assessment, later);
  assert.equal(freshEntry.covered, true);
  assert.equal(freshEntry.reviewed, true);
  assert.equal(freshEntry.attemptTaskCompleted, false);
  const freshReplay = await finish("new-id", "review XX1234 23/24", true);
  assert.equal(
    freshReplay.operation.timing.receipt.digest,
    fresh.operation.timing.receipt.digest,
  );

  const switched = await call("tasks_final_study", {
    action: "switch",
    request: "review XX1234 22/23",
    task_id: "open-attempt",
  });
  assert.equal(switched.taskId, "open-attempt");
  const switchedAgain = await call("tasks_final_study", {
    action: "switch",
    request: "review XX1234 22/23",
    task_id: "open-attempt",
  });
  assert.equal(switchedAgain.outcome, "applied");
  assert.equal(
    (await writes()).filter(([id]: [string]) => id === "open-attempt").length,
    1,
  );
  await renameOnProvider("open-attempt", "Study this paper tomorrow");
  assert.equal(
    (await inspect("review XX1234 22/23")).entry.unresolved[0].taskId,
    "open-attempt",
  );
  const switchedBack = await call("tasks_final_study", {
    action: "switch",
    request: switchPaper,
    task_id: "open-attempt",
  });
  assert.equal(switchedBack.taskId, switched.taskId);
  const beforeRefresh = await readFile(register, "utf8");
  await call("tasks_read_register");
  assert.equal(await readFile(register, "utf8"), beforeRefresh);
  assert.deepEqual((await inspect("review XX1234 21/22")).entry, firstEntry);
  assert.deepEqual((await inspect("XX1234 23/24 Final")).entry, freshEntry);
  assert.equal(
    await readFile(grading, "utf8"),
    "Legacy attempt and feedback: 64/100.\n",
  );
  assert.deepEqual(
    (await status()).map((row: { task_id: string }) => row.task_id),
    ["legacy", "same-id", "removed-id", "new-id", "open-attempt"],
  );
  assert.deepEqual((await status())[1], {
    task_id: "same-id",
    title: "XX4321 21/22 Final Review",
    status: "completed",
    do_date: "2026-08-21",
    provenance: { source: "Prior session plan", assessment: questions },
  });
  assert.equal((await status())[2].status, "cancelled");
  assert.deepEqual((await status())[4], {
    task_id: "open-attempt",
    title: "XX1234 22/23 Final",
    status: "open",
    notes: "Keep this note.",
    provenance: { assessment: switchPaper },
  });

  await writeFile(
    join(
      moduleRoot,
      `${finals}/XX1234_Final_2022-2023_Semester_1_Questions.pdf`,
    ),
    "Another paper in the same year",
  );
  const refusal = await call(
    "tasks_final_study",
    {
      action: "switch",
      request: "review XX1234 22/23",
      task_id: "open-attempt",
    },
    true,
  );
  assert.equal(refusal.failure.code, "ambiguous-target");
  assert.match(refusal.failure.message, /Semester_1_Questions/u);
  assert.equal(
    (
      await call(
        "tasks_final_study",
        {
          action: "inspect",
          request: "review 22/23",
        },
        true,
      )
    ).failure.code,
    "missing-target",
  );
  assert.equal(
    (await inspect(`review ${switchPaper}`)).sources.questions.file,
    switchPaper,
  );
  await renameOnProvider("new-id", "XX1234 23/24 Final");
  const historicalReview = (await inspect("XX1234 23/24 Final")).entry;
  assert.equal(historicalReview.reviewed, true);
  assert.equal(historicalReview.attemptTaskCompleted, true);
  assert.equal(historicalReview.reviewRecords[0].taskId, undefined);
  const changedTitle = await finish("new-id", "review XX1234 23/24", true);
  assert.equal(changedTitle.failure.code, "invalid-target");
  const laterAttempt = await call(
    "tasks_create",
    {
      title: "XX1234 23/24 Final",
      do_date: "2026-08-22",
      source_occurrence_id: "paper-23-24/attempt-1",
      assessment: later,
    },
    true,
  );
  assert.equal(laterAttempt.code, "native-clock-pending");
  await call("tasks_complete", { task_id: laterAttempt.taskId }, true);
  const bothModes = (await inspect("XX1234 23/24 Final")).entry;
  assert.equal(bothModes.assessment, later);
  assert.equal(bothModes.reviewed, true);
  assert.equal(bothModes.attemptTaskCompleted, true);
  assert.deepEqual(
    bothModes.tasks
      .filter(({ status }: { status: string }) => status === "completed")
      .map(({ taskId, mode }: { taskId: string; mode: string }) => [
        taskId,
        mode,
      ]),
    [
      ["new-id", "attempt"],
      [laterAttempt.taskId, "attempt"],
    ],
  );
  await call("tasks_complete", { task_id: "open-attempt" }, true);
  await renameOnProvider("open-attempt", "XX1234 22/23 Final Review");
  assert.equal((await inspect(`review ${switchPaper}`)).entry.reviewed, false);
  assert.deepEqual(await writes(), [
    ["legacy", { status: "completed" }],
    ["same-id", { status: "completed" }],
    ["new-id", { status: "completed" }],
    ["open-attempt", { title: "XX1234 22/23 Final Review" }],
    ["open-attempt", { title: "XX1234 22/23 Final" }],
    ["tasks", { title: "XX1234 23/24 Final", due: "2026-08-22T00:00:00.000Z" }],
    [laterAttempt.taskId, { status: "completed" }],
    ["open-attempt", { status: "completed" }],
  ]);

  await recordReview("0005", "same-id", later);
  const conflictingHistory = (await inspect(`review ${later}`)).entry;
  assert.equal(conflictingHistory.reviewed, true);
  assert.equal(
    conflictingHistory.tasks.some(
      ({ taskId }: { taskId: string }) => taskId === "same-id",
    ),
    false,
  );
  await t.test("preserves an intervening local assessment edit", async () => {
    const paper = `${finals}/XX1234_Final_2019-2020_Questions.pdf`;
    const taskId = "intervening";
    await writeFile(join(moduleRoot, paper), "Synthetic questions");
    const state = JSON.parse(await readFile(provider, "utf8"));
    state.tasks["module-list"].push({
      id: taskId,
      title: "XX1234 19/20 Final",
      status: "needsAction",
    });
    await writeFile(provider, JSON.stringify(state));
    await inspect(paper);
    const priorWrites = await writes();
    const request = GoogleUserRequester.prototype.request;
    for (const requestedPaper of [`review ${paper}`, paper]) {
      const original = await readFile(register, "utf8");
      let lists = 0;
      const interference = t.mock.method(
        GoogleUserRequester.prototype,
        "request",
        async function (
          this: GoogleUserRequester,
          options: Parameters<typeof request>[0],
        ) {
          const result = await request.call(this, options);
          if (
            options.method === "GET" &&
            String(options.url).endsWith("/lists/module-list/tasks") &&
            ++lists === 3
          ) {
            const changed = JSON.parse(await readFile(register, "utf8"));
            const row = changed.tasks.find(
              (row: { task_id: string }) => row.task_id === taskId,
            );
            row.provenance = { assessment: later };
            await writeFile(register, JSON.stringify(changed));
          }
          return result;
        },
      );
      try {
        const result = await call(
          "tasks_final_study",
          {
            action: "switch",
            request: requestedPaper,
            task_id: taskId,
          },
          true,
        );
        assert.deepEqual(await writes(), priorWrites);
        assert.equal(result.operation.code, "stale-final-selection");
        assert.equal(
          (await status()).find(
            (row: { task_id: string }) => row.task_id === taskId,
          ).provenance.assessment,
          later,
        );
        await writeFile(register, original);
      } finally {
        interference.mock.restore();
      }
    }
  });

  await t.test(
    "verifies actual timing for an already-completed legacy review",
    async () => {
      const paper = `${finals}/XX1234_Final_2020-2021_Questions.pdf`;
      const taskId = "legacy-review";
      const completed = "2026-08-27T01:30:00.000Z";
      const interval = {
        start: "2026-08-27T09:00+08:00",
        end: "2026-08-27T09:25+08:00",
        timezone: "Asia/Singapore",
      };
      await writeFile(join(moduleRoot, paper), "Synthetic questions");
      await recordReview("0006", taskId, paper);
      const priorWrites = await writes();
      const state = JSON.parse(await readFile(provider, "utf8"));
      state.tasks["module-list"].push({
        id: taskId,
        title: "XX1234 20/21 Final Review",
        status: "completed",
        completed,
        due: "2026-08-27T00:00:00.000Z",
      });
      await writeFile(provider, JSON.stringify(state));
      const args = {
        action: "complete-review",
        request: `review ${paper}`,
        task_id: taskId,
        timing_json: JSON.stringify({
          actual: {
            kind: "measured",
            intervals: [
              {
                ...interval,
                evidence: { source: "timer", ref: "fixture-legacy-review" },
              },
            ],
          },
        }),
      };
      const pending = await call("tasks_final_study", args, true);
      assert.equal(pending.outcome, "pending");
      const receipt = pending.operation.timing.receipt;
      const clock = {
        action: "clock",
        target: { semester: "Y2S1", module: "XX1234" },
        sessionId: receipt.sessionId,
        activityId: receipt.activityId,
        digest: receipt.digest,
        slot: 0,
        taskId,
        source: "computer-use",
        nonrecurring: true,
        interval,
      };
      const finishClock = (request: object, pending = false) =>
        call(
          "academic_finish",
          { request_json: JSON.stringify(request) },
          pending,
        );
      const prepared = await finishClock(
        {
          ...clock,
          stage: "prepare",
          before: null,
          observedAt: new Date().toISOString(),
        },
        true,
      );
      const witness = await finishClock({
        ...clock,
        stage: "witness",
        binding: prepared.clock.slots[0].binding,
        observedAt: new Date().toISOString(),
      });
      assert.equal(witness.clock.slots[0].current, true);
      const recorded = await call("tasks_final_study", args);
      const repeated = await call("tasks_final_study", args);
      for (const result of [recorded, repeated]) {
        assert.equal(result.outcome, "already-completed");
        assert.equal(result.taskId, taskId);
        assert.equal(result.timing.clock.state, "witnessed");
        assert.equal(result.timing.task.completedAt, completed);
        assert.equal(result.timing.receipt.digest, receipt.digest);
        assert.equal(result.entry.tasks[0].provenance, undefined);
      }
      const registerWithConflict = JSON.parse(await readFile(register, "utf8"));
      const historicalRow = registerWithConflict.tasks.find(
        (row: { task_id: string }) => row.task_id === taskId,
      );
      historicalRow.provenance = { assessment: later };
      await writeFile(register, JSON.stringify(registerWithConflict));
      const refused = await call("tasks_final_study", args, true);
      assert.equal(refused.failure.code, "invalid-target");
      assert.deepEqual(await writes(), priorWrites);
    },
  );
});
