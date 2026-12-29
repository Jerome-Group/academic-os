import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { parse } from "yaml";
import { sha256 } from "../../src/checksum.js";
import type { FinishIntent } from "../../src/finish/request.js";
import { MAX_FINISH_REQUEST_BYTES } from "../../src/finish/surface.js";
import { createMcpDispatcher } from "../../src/operations/index.js";
import {
  createConfiguredOperationsTools,
  OPERATIONS_SERVER_INFO,
} from "../../src/operations/run-operations-server.js";
import { editModuleDefinition } from "../fixtures/module-controls.js";
import { startOperationsHttpFixture } from "../support/repository-fixtures.js";

const target = { semester: "Y2S1", module: "MH2100" };
const source = "10 Learning Materials/10 Lecture Materials/Example.md";
const sourceText = "Synthetic lecture evidence.\n";
const records = "70 Learning/10 Lectures/records";
const cliPath = fileURLToPath(
  new URL("../../../bin/academic-os", import.meta.url),
);

async function fixture(t: TestContext) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "aos-finish-wire-")),
  );
  let server:
    | Awaited<ReturnType<typeof startOperationsHttpFixture>>
    | undefined;
  t.after(async () => {
    try {
      await server?.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  const configPath = join(root, "Private Cohort.json");
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "Private State");
  const moduleRoot = join(driveMount, "Semester", target.module);
  const requestPath = join(root, "request.json");
  const config = {
    driveMount,
    stateRoot,
    activeSemester: target.semester,
    semesters: {
      [target.semester]: {
        root: "Semester",
        status: "active",
        modules: [target.module],
      },
    },
    research: {
      root: "Unavailable Research",
      projects: {
        example: { folder: "Unavailable Project", status: "active" },
      },
    },
  };
  const definition = editModuleDefinition();
  const saveModule = async (path: string, data: string) => {
    const file = join(moduleRoot, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  };
  await mkdir(stateRoot, { mode: 0o700 });
  await mkdir(join(moduleRoot, records), { recursive: true });
  await writeFile(configPath, JSON.stringify(config));
  await saveModule("00 Module Admin/10 Module Definition.json", definition);
  await saveModule(
    "00 Module Admin/40 Source Map.json",
    JSON.stringify({
      units: [
        {
          unit: "01 Example",
          source: {
            topics: ["Example"],
            lectures: [source],
            textbook: [],
            tutorials: [],
          },
        },
      ],
    }),
  );
  await saveModule(
    "00 Module Admin/30 Task Register.json",
    JSON.stringify({
      list_id: "synthetic-list",
      tasks: [
        {
          task_id: "synthetic-task",
          title: "Study example",
          notes: "A private provider note.",
          status: "open",
        },
      ],
    }),
  );
  const running = await startOperationsHttpFixture({
    hosts: ["127.0.0.1"],
    port: 0,
    dispatch: createMcpDispatcher({
      tools: await createConfiguredOperationsTools(configPath),
      serverInfo: OPERATIONS_SERVER_INFO,
    }),
  });
  server = running;
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [cliPath, "finish", ...args], {
      encoding: "utf8",
      timeout: args.includes("--request") ? 30_000 : 4_000,
    });
  const cliFile = (file = requestPath) =>
    cli("--config", configPath, "--request", file, "--json");
  const cliRequest = async (value: unknown) => {
    await writeFile(requestPath, JSON.stringify(value));
    const result = cliFile();
    assert.ok(!result.error, String(result.error));
    return { status: result.status, report: JSON.parse(result.stdout) };
  };
  const send = async (method: string, params?: unknown, headers = {}) => {
    const url = running.urls[0];
    assert.ok(url);
    const response = await running.fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const rpc = async (method: string, params?: unknown, headers = {}) => {
    const answer = await send(method, params, headers);
    assert.equal(answer.error, undefined, JSON.stringify(answer));
    return answer.result;
  };
  const mcp = (args: unknown) =>
    rpc("tools/call", { name: "academic_finish", arguments: args });
  const mcpRequest = async (value: unknown) => {
    const result = await mcp({ request_json: JSON.stringify(value) });
    return {
      failed: result.isError,
      report: JSON.parse(result.content[0].text),
    };
  };
  return {
    cli,
    cliFile,
    configPath,
    cliRequest,
    rpc,
    send,
    mcp,
    mcpRequest,
    requestPath,
    moduleRoot,
    root,
    stateRoot,
    saveModule,
    server: running,
  };
}

const inspect = { action: "inspect", target };

function assertNoStoragePaths(value: unknown, root: string) {
  const serialized = JSON.stringify(value);
  assert.ok(!serialized.includes(root));
  assert.ok(!serialized.includes("Private State"));
  assert.ok(!serialized.includes("Private Cohort"));
  assert.ok(!serialized.includes("A private provider note"));
}

test("closeout eval: public Finish CLI and Operations resume the same record and split effort", async (t) => {
  const f = await fixture(t);
  const cliHelp = f.cli("--help");
  assert.equal(cliHelp.status, 0, cliHelp.stderr);
  assert.match(cliHelp.stdout, /finish --config <private-config> --request/u);

  const tools = (await f.rpc("tools/list")).tools;
  const finish = tools.find(
    (entry: { name: string }) => entry.name === "academic_finish",
  );
  assert.ok(finish);
  assert.match(finish.description, /inspect, plan, commit, resume or clock/u);
  assert.match(finish.description, /\{"action":"schema","for":"commit"\}/u);
  assert.match(
    finish.inputSchema.properties.request_json.description,
    /\{"action":"inspect","target":\{"semester":"Y2S1","module":"MH2100"\}\}/u,
  );
  assert.deepEqual(finish.inputSchema.required, ["request_json"]);
  assert.equal(finish.inputSchema.additionalProperties, false);
  assert.equal(
    finish.inputSchema.properties.request_json.maxLength,
    MAX_FINISH_REQUEST_BYTES,
  );
  assert.equal(
    tools.some(({ name }: { name: string }) => name === "tasks_apply_plan"),
    false,
  );

  const first = await f.cliRequest(inspect);
  assert.equal(first.status, 0);
  assert.equal(first.report.outcome, "inspected");
  assert.equal(first.report.tasks.freshness, "register-only");
  assert.deepEqual(await f.mcpRequest(inspect), {
    failed: false,
    report: first.report,
  });
  assertNoStoragePaths(first.report, f.root);
  assert.equal(first.report.forecast, undefined);
  const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const horizon = { start: `${date}T09:00Z`, end: `${date}T10:00Z` };
  const forecast = {
    ...inspect,
    forecast: {
      horizon,
      estimate: { date, kind: "tutorial", ownerMinutes: 35 },
    },
  };
  const invalid = await f.cliRequest({
    ...forecast,
    forecast: {
      horizon: { start: horizon.end, end: horizon.start },
    },
  });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.report.error.code, "invalid-arguments");
  const cliForecast = await f.cliRequest(forecast);
  const opsForecast = await f.mcpRequest(forecast);
  assert.equal(cliForecast.status, 0);
  assert.equal(opsForecast.failed, false);
  for (const { report } of [cliForecast, opsForecast]) {
    assert.deepEqual(report.forecast?.estimate, {
      kind: "minutes",
      date,
      minutes: 35,
      basis: "override",
    });
    const { observedAt, ...snapshot } = report.forecast.reservations;
    assert(Number.isFinite(Date.parse(observedAt)));
    assert.deepEqual(snapshot, {
      coverage: forecast.forecast.horizon,
      busy: [],
      complete: true,
    });
  }
  const reservations = cliForecast.report.forecast.reservations;
  const placement = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../../../skills/finish/scripts/place.mjs", import.meta.url),
      ),
    ],
    {
      input: JSON.stringify({
        timezone: "UTC",
        now: reservations.observedAt,
        availability: {
          calendar: {
            complete: true,
            coverage: horizon,
            observedAt: reservations.observedAt,
            busy: [],
          },
          nativeTasks: {
            complete: true,
            coverage: horizon,
            observedAt: reservations.observedAt,
            busy: [],
          },
          reservations,
        },
        work: [{ id: "example", minutes: 35, windows: [horizon] }],
      }),
      encoding: "utf8",
    },
  );
  assert.equal(placement.status, 0, placement.stderr);
  assert.match(placement.stdout, new RegExp(`${date}T09:35`, "u"));

  const helper = join(f.root, "effort.mjs");
  await copyFile("skills/finish/scripts/effort.mjs", helper);
  const origin = Date.parse("2030-02-05T09:00:00+08:00") / 1_000;
  const at = (minute: number) => origin + minute * 60;
  const estimate = spawnSync(process.execPath, [helper], {
    cwd: f.root,
    input: JSON.stringify({
      timezone: "Asia/Singapore",
      threadId: "synthetic-thread",
      turns: [
        {
          id: "start",
          activityId: "synthetic-lecture",
          startedAt: at(0),
          completedAt: at(1),
          status: "completed",
        },
        {
          id: "finish",
          activityId: "synthetic-lecture",
          startedAt: at(14),
          completedAt: at(15),
          status: "completed",
        },
      ],
      interruptions: [{ start: at(5), end: at(9) }],
    }),
    encoding: "utf8",
    timeout: 4_000,
  });
  assert.equal(estimate.status, 0, estimate.stderr);
  const {
    sessionId,
    activities: [{ actual }],
  } = JSON.parse(estimate.stdout);
  assert.equal(actual.kind, "estimated");
  const attempt = "70 Learning/10 Lectures/01 Example/Example_Attempt.md";
  const attemptText = "Synthetic owner attempt preserved for the session.\n";
  await f.saveModule(attempt, attemptText);
  const registerPath = "00 Module Admin/30 Task Register.json";
  const openTask = { listId: "synthetic-list", taskId: "synthetic-task" };
  const collision = {
    task_id: "other-task",
    title: "Study example",
    notes: "A private provider note.",
    status: "open",
  };
  const selectedTask = { ...collision, task_id: openTask.taskId };
  const register = JSON.stringify({
    list_id: openTask.listId,
    tasks: [collision, selectedTask],
  });
  await f.saveModule(registerPath, register);

  const intent = {
    action: "commit",
    target,
    definitionSha256: first.report.definitionSha256,
    date: "2030-02-05",
    sessionId,
    actual,
    activityId: "synthetic-lecture",
    evidenceRef: "synthetic-evidence",
    title: "Study example",
    kind: "lecture",
    record: {
      scope: { area: "10 Lectures", units: ["01 Example"] },
      status: "partial",
      openTask,
      covered: "Read the synthetic source and checked its example.",
      next: "Practice the synthetic example.",
      sources: [
        {
          file: source,
          locator: "Example section",
          sha256: sha256(sourceText),
        },
      ],
      artifacts: [
        { path: attempt, sha256: sha256(attemptText), role: "attempt" },
      ],
      outstanding: ["Independent practice."],
    },
  } satisfies FinishIntent;
  const ambiguousEffect = await f.cliRequest({
    ...intent,
    task: { name: "complete", ...openTask },
    record: { ...intent.record, status: "complete", outstanding: [] },
  });
  assert.equal(ambiguousEffect.status, 2);
  assert.match(ambiguousEffect.report.error.message, /record\.openTask/u);
  const recordHome = join(f.moduleRoot, records);
  const unavailableHome = join(dirname(recordHome), ".unavailable-records");
  const priorName = "0001-prior.md";
  const priorBody = "---\ndate: 2030-02-04\n---\n# Prior record\n";
  await f.saveModule(`${records}/${priorName}`, priorBody);
  await rename(recordHome, unavailableHome);
  const pending = await f.cliRequest(intent);
  assert.equal(pending.status, 2);
  assert.equal(pending.report.outcome, "pending");
  assert.equal(pending.report.issue.code, "record-directory-missing");
  assert.equal(pending.report.receipt.phase, "prepared");
  assertNoStoragePaths(pending.report, f.root);

  const resume = {
    action: "resume",
    target,
    sessionId: intent.sessionId,
    activityId: intent.activityId,
  };
  const discovered = await f.cliRequest(inspect);
  assert.equal(discovered.status, 0);
  assert.equal(discovered.report.page.pendingCount, 1);
  const [parked] = discovered.report.pending;
  assert.equal(parked.digest, pending.report.receipt.digest);
  assert.equal(parked.sessionId, resume.sessionId);
  assert.equal(parked.activityId, resume.activityId);
  assert.equal(discovered.report.latestRecord, undefined);
  assert.deepEqual(await f.mcpRequest(resume), {
    failed: true,
    report: pending.report,
  });
  await assert.rejects(lstat(recordHome), { code: "ENOENT" });
  assert.deepEqual(await readdir(unavailableHome), [priorName]);
  assert.equal(
    await readFile(join(unavailableHome, priorName), "utf8"),
    priorBody,
  );

  await symlink(unavailableHome, recordHome);
  const unsafe = await f.cliRequest(resume);
  assert.equal(unsafe.status, 2);
  assert.equal(unsafe.report.outcome, "conflict");
  assert.equal(unsafe.report.issue.code, "unsafe-record-evidence");
  assert.equal(unsafe.report.receipt.digest, parked.digest);
  assert.equal(await readlink(recordHome), unavailableHome);
  assert.deepEqual(await readdir(unavailableHome), [priorName]);
  await rm(recordHome);
  await rename(unavailableHome, recordHome);
  const restored = await f.mcpRequest(resume);
  assert.equal(restored.failed, true);
  assert.equal(restored.report.issue.code, "record-unverified");
  assert.equal(restored.report.receipt.digest, parked.digest);
  await f.saveModule(source, sourceText);
  await f.saveModule(
    registerPath,
    JSON.stringify({
      list_id: openTask.listId,
      tasks: [collision, { ...selectedTask, status: "completed" }],
    }),
  );
  const unresolved = await f.cliRequest(resume);
  assert.equal(unresolved.status, 2);
  assert.equal(unresolved.report.issue.code, "record-open-task-unverified");
  assert.deepEqual(await readdir(recordHome), [priorName]);
  await f.saveModule(registerPath, register);
  const applied = await f.mcpRequest(resume);
  assert.equal(applied.failed, false, JSON.stringify(applied));
  assert.equal(applied.report.outcome, "applied");
  assert.equal(applied.report.receipt.phase, "done");
  assert.equal(applied.report.receipt.digest, parked.digest);
  const record = applied.report.latestRecord;
  assert.match(record.path, /^70 Learning\/10 Lectures\/records\/0002-/u);
  assert.equal(await readFile(join(recordHome, priorName), "utf8"), priorBody);
  const body = await readFile(join(f.moduleRoot, record.path), "utf8");
  assert.equal(sha256(body), record.sha256);
  assert.ok(body.includes(JSON.stringify(openTask)));
  assert.match(body, /Actual effort: estimated/u);
  assert.match(
    body,
    /2030-02-05T01:01:00.000Z to 2030-02-05T01:05:00.000Z \(Asia\/Singapore, codex-events\)/u,
  );
  assert.match(body, /2030-02-05T01:09:00.000Z to 2030-02-05T01:14:00.000Z/u);
  assert.doesNotMatch(
    body,
    /other-task|A private provider note|synthetic-thread|synthetic-evidence/u,
  );
  assert.equal(applied.report.task, undefined);
  assert.equal(applied.report.receipt.taskLink, undefined);
  assert.equal(applied.report.receipt.plan, undefined);
  assert.equal(applied.report.effort.plannedMinutes, 0);
  assert.equal(applied.report.clock, undefined);
  assert.equal(
    await readFile(join(f.moduleRoot, registerPath), "utf8"),
    register,
  );
  assert.deepEqual(await f.cliRequest(resume), {
    status: 0,
    report: applied.report,
  });
  assertNoStoragePaths(applied.report, f.root);

  const updatedRegister = JSON.stringify({
    list_id: openTask.listId,
    tasks: [
      collision,
      { ...selectedTask, status: "completed", notes: "Owner edit." },
    ],
  });
  await f.saveModule(registerPath, updatedRegister);
  const replay = await f.cliRequest(resume);
  assert.equal(replay.status, 0);
  assert.deepEqual(replay.report.latestRecord, record);
  assert.equal(await readFile(join(f.moduleRoot, record.path), "utf8"), body);
  assert.equal(
    await readFile(join(f.moduleRoot, registerPath), "utf8"),
    updatedRegister,
  );

  const fresh = await f.cliRequest(inspect);
  assert.equal(fresh.report.effort.estimatedMinutes, 9);
  assert.equal(fresh.report.effort.plannedMinutes, 0);
  assert.equal(fresh.report.recent[0].plan, undefined);
  assert.equal(fresh.report.effort.measuredMinutes, 0);
  assert.deepEqual(
    fresh.report.effort.intervals.map(
      ({ start, end }: { start: string; end: string }) => [start, end],
    ),
    [
      ["2030-02-05T01:01:00.000Z", "2030-02-05T01:05:00.000Z"],
      ["2030-02-05T01:09:00.000Z", "2030-02-05T01:14:00.000Z"],
    ],
  );
  assert.equal(
    await readFile(join(f.moduleRoot, attempt), "utf8"),
    attemptText,
  );

  const conflict = await f.mcpRequest({ ...intent, title: "Changed intent" });
  assert.equal(conflict.failed, true);
  assert.equal(conflict.report.outcome, "conflict");
  assert.equal(conflict.report.issue.code, "finish-intent-conflict");
  const requestedSchedule = {
    action: "plan",
    target,
    definitionSha256: first.report.definitionSha256,
    sessionId: intent.sessionId,
    activityId: "synthetic-schedule",
    title: "Review example",
    kind: "tutorial",
    date: "2026-12-26",
    evidenceRef: "synthetic-owner-turn",
    plan: {
      kind: "minutes",
      date: "2026-12-27",
      minutes: 35,
      basis: "override",
    },
    task: {
      name: "change",
      listId: "synthetic-list",
      taskId: "synthetic-task",
      doDate: "2026-12-27",
    },
  } satisfies FinishIntent;
  const noTasks = await f.mcpRequest(requestedSchedule);
  assert.equal(noTasks.failed, true);
  assert.equal(noTasks.report.outcome, "pending");
  assert.equal(noTasks.report.issue.code, "tasks-unconfigured");
  assert.equal(noTasks.report.receipt.plan.minutes, 35);
  assert.deepEqual(await f.cliRequest(requestedSchedule), {
    status: 2,
    report: noTasks.report,
  });
  assert.deepEqual((await readdir(recordHome)).sort(), [
    priorName,
    basename(record.path),
  ]);
});

test("Finish CLI and Operations expose exact inspection beyond the first Task page", async (t) => {
  const f = await fixture(t);
  const tasks = Array.from({ length: 52 }, (_, index) => ({
    task_id: `fixture-task-${index}`,
    title: `Synthetic Task ${index}`,
    status: "open",
  }));
  await f.saveModule(
    "00 Module Admin/30 Task Register.json",
    JSON.stringify({ list_id: "synthetic-list", tasks }),
  );
  const full = await f.mcpRequest(inspect);
  assert.equal(full.failed, false);
  assert.equal(full.report.tasks.count, 52);
  assert.equal(full.report.tasks.entries.length, 50);
  assert.equal(full.report.tasks.entries.at(-1).taskId, "fixture-task-49");

  const request = { ...inspect, taskId: "fixture-task-51" };
  const selected = await f.mcpRequest(request);
  assert.equal(selected.failed, false);
  assert.deepEqual(selected.report, {
    ...full.report,
    tasks: {
      ...full.report.tasks,
      entries: [
        { taskId: request.taskId, title: "Synthetic Task 51", status: "open" },
      ],
    },
  });
  assert.deepEqual(await f.cliRequest(request), {
    status: 0,
    report: selected.report,
  });
  const offset = await f.mcpRequest({ ...request, taskOffset: 1 });
  assert.deepEqual(offset.report.tasks.entries, []);
  assert.equal(offset.report.tasks.count, 52);
  const malformed = await f.mcpRequest({ ...request, taskId: 51 });
  assert.equal(malformed.failed, true);
  assert.equal(malformed.report.failure.code, "invalid-arguments");
});

test("Finish discovers action schemas without a target and reports only known invalid fields", async (t) => {
  const f = await fixture(t);
  await rm(f.configPath);
  const full = f.cli("--schema");
  assert.equal(full.status, 0, full.stderr);
  const inline = f.cli("--schema", "--inline");
  assert.equal(inline.status, 0, inline.stderr);
  assert.ok(
    Buffer.byteLength(full.stdout) < Buffer.byteLength(inline.stdout) / 3,
  );
  const fullSchema = JSON.parse(full.stdout);
  assert.equal(fullSchema.$schema, "http://json-schema.org/draft-07/schema#");
  const { definitions, ...rootSchema } = fullSchema;
  assert.ok(Object.keys(definitions).length);
  const expanded = JSON.parse(
    JSON.stringify(rootSchema, (_key, value) => {
      if (!value?.$ref) return value;
      assert.match(value.$ref, /^#\/definitions\/s[0-9]+$/u);
      const definition = definitions[value.$ref.split("/").at(-1)];
      assert.ok(definition);
      return definition;
    }),
  );
  const inlineSchema = JSON.parse(inline.stdout);
  assert.deepEqual(expanded, inlineSchema);
  const strictAjv = new Ajv({ strict: true, validateFormats: false });
  for (const schema of [fullSchema, inlineSchema]) {
    const validate = strictAjv.compile(schema);
    assert.equal(validate(inspect), true);
    assert.equal(
      validate({ ...inspect, target: { ...target, module: false } }),
      false,
    );
    assert.equal(validate({ ...inspect, unexpected: true }), false);
  }

  const ajv = new Ajv({ strict: false, validateFormats: false });
  for (const action of ["inspect", "plan", "commit", "resume", "clock"]) {
    const selection = { action: "schema", for: action };
    const reply = await f.mcp({ request_json: JSON.stringify(selection) });
    assert.equal(reply.isError, false);
    const text = reply.content[0].text;
    assert.ok(Buffer.byteLength(text) < Buffer.byteLength(full.stdout));
    const report = JSON.parse(text);
    assert.equal(report.outcome, "schema");
    const cli = f.cli("--schema", "--action", action);
    assert.equal(cli.status, 0, cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout), report.schema);
    const validate = ajv.compile(report.schema);
    assert.equal(validate(inspect), action === "inspect");
    if (action === "plan" || action === "commit")
      assert.equal(report.schema.properties.action.const, action);
    assertNoStoragePaths(reply, f.root);
  }

  const privateKey = `${f.root}/private-field`;
  const privateValue = `${f.root}/private-value`;
  const plan = {
    action: "plan",
    target,
    definitionSha256: "a".repeat(64),
    sessionId: "example-session",
    activityId: "example-activity",
    date: "2026-12-27",
    kind: "tutorial",
    title: "Example",
    evidenceRef: "example-evidence",
  };
  const malformed = [
    {
      document: {
        ...inspect,
        target: { ...target, module: false },
        forecast: { horizon: { start: privateValue, end: [] } },
      },
      path: /target\.module, forecast\.horizon\.start, forecast\.horizon\.end/u,
    },
    {
      document: {
        ...plan,
        task: {
          name: "create",
          listId: "example-list",
          sourceOccurrenceId: "example-occurrence",
          title: "Example",
          doDate: "2026-12-27",
          provenance: { [privateKey]: privateValue },
        },
      },
      path: /task\.provenance/u,
    },
    {
      document: { ...plan, task: { name: privateValue } },
      path: /task\.name/u,
    },
    {
      document: { ...plan, action: "commit", clockCorrections: [{}] },
      path: /clockCorrections\[0\]\.before, clockCorrections\[0\]\.after/u,
    },
  ];
  for (const { document, path } of malformed) {
    const result = await f.mcpRequest(document);
    assert.equal(result.failed, true);
    assert.equal(result.report.failure.code, "invalid-arguments");
    assert.match(result.report.failure.message, path);
    assertNoStoragePaths(result, f.root);
    const cli = await f.cliRequest(document);
    assert.equal(cli.status, 2);
    assert.deepEqual(cli.report.error, result.report.failure);
  }

  for (const selection of [
    { action: "schema" },
    { action: "schema", for: privateValue },
    { action: "schema", for: "inspect", [privateKey]: privateValue },
  ]) {
    const result = await f.mcpRequest(selection);
    assert.equal(result.failed, true);
    assert.equal(result.report.failure.code, "invalid-arguments");
    assertNoStoragePaths(result, f.root);
  }
  assert.equal(f.cli("--schema", "--action", privateValue).status, 2);
  assert.equal(f.cli("--schema", "--config", f.configPath).status, 2);
  assert.equal(f.cli("--inline").status, 2);
  assert.equal(f.cli("--schema", "--inline", "--action", "inspect").status, 2);
  assert.deepEqual(await readdir(f.stateRoot), []);
});

test("Finish rejects ambiguous or oversized input and keeps storage paths private", async (t) => {
  const f = await fixture(t);
  const { target: _target, ...rest } = inspect;
  const badDocuments = [
    '{"action":"inspect","target":{"semester":"Y2S1","module":"MH2100","mo\\u0064ule":"MH2100"}}',
    JSON.stringify({ ...rest, target: { ...target, stateRoot: f.root } }),
    JSON.stringify({ ...rest, target, requesters: { write: f.root } }),
  ];
  for (const document of badDocuments) {
    await writeFile(f.requestPath, document);
    const cli = f.cliFile();
    assert.equal(cli.status, 2, cli.stderr);
    assert.equal(JSON.parse(cli.stdout).error.code, "invalid-arguments");
    assertNoStoragePaths(cli.stdout, f.root);
    const mcp = await f.mcp({ request_json: document });
    assert.equal(mcp.isError, true);
    assert.equal(
      JSON.parse(mcp.content[0].text).failure.code,
      "invalid-arguments",
    );
    assertNoStoragePaths(mcp, f.root);
  }

  const asciiOverflow =
    JSON.stringify(inspect) + " ".repeat(MAX_FINISH_REQUEST_BYTES);
  await writeFile(f.requestPath, asciiOverflow);
  const cliOversized = f.cliFile();
  assert.equal(cliOversized.status, 2, cliOversized.stderr);
  assert.equal(JSON.parse(cliOversized.stdout).error.code, "invalid-arguments");
  const oversized = await f.send("tools/call", {
    name: "academic_finish",
    arguments: { request_json: asciiOverflow },
  });
  assert.equal(oversized.error?.code, -32602);
  assert.equal(oversized.result, undefined);
  assertNoStoragePaths(oversized, f.root);

  const unicode = JSON.stringify(inspect).replace(
    "MH2100",
    "é".repeat(MAX_FINISH_REQUEST_BYTES / 2),
  );
  const oversizedBytes = await f.mcp({ request_json: unicode });
  assert.equal(oversizedBytes.isError, true);
  assert.match(oversizedBytes.content[0].text, /exceeds 1 MiB/u);

  const args = await f.send("tools/call", {
    name: "academic_finish",
    arguments: { request_json: JSON.stringify(inspect), [f.root]: "invalid" },
  });
  assert.equal(args.error.code, -32602);
  assert.equal(args.result, undefined);
  assertNoStoragePaths(args, f.root);

  await writeFile(f.requestPath, JSON.stringify(inspect));
  const linked = join(f.root, "linked.json");
  await symlink(f.requestPath, linked);
  const badFile = f.cliFile(linked);
  assert.equal(badFile.status, 2);
  assert.equal(JSON.parse(badFile.stdout).error.code, "invalid-arguments");

  if (process.platform !== "win32") {
    const fifo = join(f.root, "request.fifo");
    const created = spawnSync("mkfifo", [fifo]);
    assert.equal(created.status, 0, String(created.error));
    const refused = f.cliFile(fifo);
    assert.ok(!refused.error, String(refused.error));
    assert.equal(refused.status, 2);
  }

  const url = f.server.urls[0];
  assert.ok(url);
  const rejected = await f.server.fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://example.invalid",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "academic_finish",
        arguments: { request_json: JSON.stringify(inspect) },
      },
    }),
  });
  assert.equal(rejected.status, 403);

  const missing = { action: "inspect", target: { researchProject: "example" } };
  assert.equal((await f.cliRequest(missing)).status, 2);
  const unavailable = await f.mcpRequest(missing);
  assert.equal(unavailable.failed, true);
  assert.equal(unavailable.report.failure.code, "invalid-config");
  assertNoStoragePaths(unavailable.report, f.root);
  assert.deepEqual(await readdir(f.stateRoot), []);
  assert.deepEqual(await readdir(join(f.moduleRoot, records)), []);
});

test("public Finish CLI and configured Operations share interval-plan history", async (t) => {
  const f = await fixture(t);
  const opened = await f.mcpRequest(inspect);
  const plan = {
    action: "plan",
    target,
    definitionSha256: opened.report.definitionSha256,
    sessionId: "previous-unit",
    activityId: "study",
    date: "2026-12-01",
    kind: "lecture",
    title: "Study example",
    evidenceRef: "previous-plan",
    workload: 2,
    plan: {
      kind: "intervals",
      intervals: [
        {
          start: "2026-12-01T09:00+08:00",
          end: "2026-12-01T10:20+08:00",
          timezone: "Asia/Singapore",
        },
      ],
    },
  };
  assert.equal((await f.cliRequest(plan)).status, 0);
  const { plan: _previousPlan, ...intent } = plan;
  const next = {
    ...intent,
    sessionId: "next-unit",
    date: "2026-12-04",
    evidenceRef: "next-plan",
  };
  const result = await f.mcpRequest(next);
  assert.equal(result.failed, false);
  assert.deepEqual(result.report.receipt.plan, {
    kind: "minutes",
    date: next.date,
    basis: "history",
    minutes: 80,
  });
  assert.deepEqual(await f.cliRequest(next), {
    status: 0,
    report: result.report,
  });
});

test("Finish exercise sets accept unit background and require exact questions to complete", async (t) => {
  const f = await fixture(t);
  const sourceMap = "00 Module Admin/40 Source Map.json";
  const unit = "01 Example";
  const block = "Practice A";
  const questions = "20 Tutorials/Practice A.md";
  const marking = "20 Tutorials/Practice A marking.md";
  const other = "20 Tutorials/Practice B.md";
  const unrelated = "10 Learning Materials/Unrelated.md";
  const tutorials = "70 Learning/20 Tutorials/records";
  const evidence = (file: string) => ({
    file,
    locator: "Q1",
    sha256: sha256(sourceText),
  });
  const mapped = (file: string, role: string) => ({
    file,
    locator: "Q1",
    role,
  });
  const map = {
    units: [
      {
        unit,
        source: {
          topics: ["Example"],
          lectures: [source],
          textbook: [],
          tutorials: [other],
          supplementary_materials: [other],
        },
      },
      {
        unit: "02 Unrelated",
        source: {
          topics: ["Unrelated"],
          lectures: [unrelated],
          textbook: [],
          tutorials: [],
        },
      },
    ],
    exercise_sets: [
      {
        block,
        exercises: "Q1",
        units: [unit],
        sources: [
          mapped(questions, "questions"),
          mapped(marking, "marking-guide"),
        ],
      },
      {
        block: "Practice B",
        exercises: "Q1",
        units: [unit],
        sources: [mapped(other, "questions")],
      },
    ],
  };
  await f.saveModule(sourceMap, JSON.stringify(map));
  await mkdir(join(f.moduleRoot, tutorials), { recursive: true });
  for (const file of [questions, marking, source, other, unrelated])
    await f.saveModule(file, sourceText);
  const selected = await f.cliRequest(inspect);
  const request = {
    action: "commit",
    target,
    definitionSha256: selected.report.definitionSha256,
    date: "2030-02-05",
    sessionId: "exercise-closeout",
    activityId: "practice-a",
    evidenceRef: "synthetic-evidence",
    title: "Renamed Practice Task",
    kind: "tutorial",
    record: {
      scope: { area: "20 Tutorials", target: block, units: [unit] },
      status: "partial",
      covered: "Checked Q1 with its marking guide and lecture context.",
      next: "Continue independently.",
      sources: [questions, marking, source].map(evidence),
      artifacts: [],
      outstanding: ["Q2"],
    },
  } satisfies FinishIntent;
  const accepted = await f.cliRequest(request);
  assert.equal(
    accepted.report.outcome,
    "applied",
    JSON.stringify(accepted.report),
  );
  const saved = accepted.report.latestRecord;
  const bytes = await readFile(join(f.moduleRoot, saved.path), "utf8");
  const header = parse(bytes.split("---\n")[1] ?? "");
  assert.deepEqual(header.units, [unit]);
  assert.equal(header.unit, undefined);
  assert.equal(header.target, block);
  for (const file of [questions, marking, source])
    assert.ok(bytes.includes(file));

  for (const file of [other, unrelated]) {
    const activityId = file === other ? "cross-target" : "cross-unit";
    const bad = await f.cliRequest({
      ...request,
      activityId,
      evidenceRef: activityId,
      record: {
        ...request.record,
        sources: [...request.record.sources, evidence(file)],
      },
    });
    assert.equal(bad.status, 2);
    assert.equal(bad.report.issue.code, "record-source-out-of-scope");
    assert.match(bad.report.issue.next, /selected target and units/u);
    assert.ok(!bad.report.issue.next.includes(file));
  }

  const incomplete = {
    ...request,
    activityId: "missing-questions",
    evidenceRef: "missing-questions",
    record: {
      ...request.record,
      status: "complete",
      sources: [marking, source].map(evidence),
      outstanding: [],
    },
  } satisfies FinishIntent;
  const pending = await f.cliRequest(incomplete);
  assert.equal(pending.status, 2);
  assert.equal(pending.report.issue.code, "record-issued-questions-required");
  assert.match(pending.report.issue.next, /exact issued questions/u);
  assert.equal((await readdir(join(f.moduleRoot, tutorials))).length, 1);

  const corrected = await f.cliRequest({
    ...incomplete,
    supersedes: pending.report.receipt.digest,
    record: { ...incomplete.record, sources: request.record.sources },
  });
  assert.equal(
    corrected.report.outcome,
    "applied",
    JSON.stringify(corrected.report),
  );
  const issued = map.exercise_sets[0]?.sources[0];
  assert.ok(issued);
  issued.role = "legacy handout";
  await f.saveModule(sourceMap, JSON.stringify(map));
  const replay = await f.cliRequest({
    action: "resume",
    target,
    sessionId: request.sessionId,
    activityId: incomplete.activityId,
  });
  assert.equal(replay.status, 0);
  assert.deepEqual(replay.report.latestRecord, corrected.report.latestRecord);
  assert.equal((await readdir(join(f.moduleRoot, tutorials))).length, 2);
});

test("Finish startup batches exact Module and Research context through CLI and Operations", async (t) => {
  const f = await fixture(t);
  const procedure =
    "# Edited Teaching Procedure\n\nKeep this custom review in full.\n";
  const files = {
    "AGENTS.md": "# Synthetic Module router\n",
    "00 Module Admin/00 Module Profile.md": "# Synthetic Profile\n",
    "docs/00 Structure and Naming.md": "# Synthetic structure\n",
    "docs/20 Teaching Procedure.md": procedure,
    "70 Learning/templates/preferences.md": "# Shared preferences\n",
    "70 Learning/preferences.local.md": "# Owner's exact preference\n",
  };
  for (const [path, text] of Object.entries(files))
    await f.saveModule(path, text);
  const record = `${records}/0001-example.md`;
  const prior =
    "---\ndate: 2026-12-24\ntarget: 01 Example\n---\n\nExact prior work.\n";
  await f.saveModule(record, prior);
  const moduleRequest = {
    ...inspect,
    recordCursor: { area: "10 Lectures", target: "01 Example" },
    taskId: "synthetic-task",
  };

  const projectRoot = join(
    f.root,
    "Drive",
    "Unavailable Research",
    "Unavailable Project",
  );
  const meeting = "2026-12-25 Example discussion";
  const meetingNote = `20 Supervisor Meetings/${meeting}/Meeting.md`;
  const researchRecord = `20 Supervisor Meetings/${meeting}/10 Learning/records/0001-example.md`;
  const researchPrior =
    "---\ndate: 2026-12-24\nunit: 01 Example\n---\n\nExact research work.\n";
  const researchProcedure =
    "# Edited Research Procedure\n\nRetain my custom research preparation.\n";
  const projectFiles = {
    "AGENTS.md": "# Synthetic Research router\n",
    "00 Project Admin/00 Project Profile.md": "# Synthetic Project Profile\n",
    "00 Project Admin/10 Project Definition.json": JSON.stringify({
      contract_version: 4,
      project: {
        key: "example",
        folder: "Unavailable Project",
        title: "Synthetic Project",
        status: "active",
      },
      profile: "generic",
      evidence: { identity: "owner-supplied", confirmation: "confirmed" },
    }),
    "00 Project Admin/30 Task Register.json": JSON.stringify({
      list_id: "research-list",
      tasks: [],
    }),
    "docs/00 Structure and Naming.md": "# Synthetic structure\n",
    "docs/20 Research Procedure.md": researchProcedure,
    "60 Templates/preferences.md": "# Research preferences\n",
    [meetingNote]: "# Meeting\n\nOriginal meeting evidence.\n",
    [researchRecord]: researchPrior,
  };
  for (const [path, text] of Object.entries(projectFiles)) {
    const destination = join(projectRoot, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, text);
  }
  const researchRequest = {
    action: "inspect",
    target: { researchProject: "example" },
    recordCursor: { area: "10 Learning", meeting, unit: "01 Example" },
  };
  const startInOperations = async (request: unknown) => {
    const mcp = await f.mcp({
      request_json: JSON.stringify(request),
      workspace_context: "start",
    });
    assert.equal(mcp.isError, false, mcp.content[0].text);
    return JSON.parse(mcp.content[0].text);
  };
  const start = async (request: unknown) => {
    await writeFile(f.requestPath, JSON.stringify(request));
    const result = f.cli(
      "--config",
      f.configPath,
      "--request",
      f.requestPath,
      "--start",
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const packet = JSON.parse(result.stdout);
    assert.deepEqual(packet, await startInOperations(request));
    const { workspace, ...inspection } = packet;
    assert.deepEqual(inspection, (await f.mcpRequest(request)).report);
    assertNoStoragePaths(packet, f.root);
    return packet;
  };
  const module = await start(moduleRequest);
  assert.deepEqual(module.workspace.cursor, moduleRequest.recordCursor);
  assert.deepEqual(module.workspace.issues, []);
  assert.equal(module.tasks.entries[0].taskId, "synthetic-task");
  assert.equal(module.workspace.sourceMap.selection.name, "01 Example");
  assert.deepEqual(
    module.workspace.documents.find(
      ({ path }: { path: string }) => path === record,
    ),
    {
      path: record,
      text: prior,
      sha256: sha256(prior),
    },
  );
  for (const [path, text] of Object.entries(files)) {
    assert.deepEqual(
      module.workspace.documents.find(
        (entry: { path: string }) => entry.path === path,
      ),
      { path, text, sha256: sha256(text) },
    );
  }

  const research = await start(researchRequest);
  assert.deepEqual(research.workspace.cursor, researchRequest.recordCursor);
  assert.deepEqual(research.workspace.issues, []);
  assert.equal(research.workspace.sourceMap, undefined);
  assert.equal(
    research.workspace.sourceRegister,
    "00 Project Admin/20 Source Register.json",
  );
  const clientRoot = join(f.root, "Alternate Client Mount");
  const copiedHelper = join(clientRoot, "inspect.mjs");
  await mkdir(clientRoot);
  await copyFile("skills/finish/scripts/inspect.mjs", copiedHelper);
  await copyFile(
    "skills/finish/scripts/workspace.mjs",
    join(clientRoot, "workspace.mjs"),
  );
  const fromWorkspace = (path: string, cursor: unknown, taskId?: string) =>
    spawnSync(
      process.execPath,
      [copiedHelper, path, JSON.stringify(cursor), ...(taskId ? [taskId] : [])],
      { encoding: "utf8", timeout: 4_000 },
    );
  for (const [folder, path, exact, expected] of [
    [
      f.moduleRoot,
      "00 Module Admin/10 Module Definition.json",
      moduleRequest,
      module,
    ],
    [
      projectRoot,
      "00 Project Admin/10 Project Definition.json",
      researchRequest,
      research,
    ],
  ] as const) {
    const selection = join(clientRoot, basename(folder));
    const clientDefinition = join(selection, path);
    await mkdir(dirname(clientDefinition), { recursive: true });
    await copyFile(join(folder, path), clientDefinition);
    const taskId = "taskId" in exact ? exact.taskId : undefined;
    const result = fromWorkspace(selection, exact.recordCursor, taskId);
    assert.equal(result.status, 0, result.stderr);
    const request = JSON.parse(result.stdout);
    assert.deepEqual(request.target, {
      ...("module" in exact.target
        ? { module: exact.target.module }
        : { researchProject: exact.target.researchProject }),
      definitionSha256: expected.definitionSha256,
    });
    assert(!result.stdout.includes(clientRoot));
    assert.deepEqual(await start(request), expected);
    const { workspace: _controls, ...inspected } = expected;
    assert.deepEqual(await f.cliRequest(request), {
      status: 0,
      report: inspected,
    });
    const { recordCursor: _cursor, ...unscoped } = request;
    assert.equal(
      (await f.mcpRequest(unscoped)).report.failure.code,
      "invalid-arguments",
    );
    assert.equal(
      (
        await f.mcpRequest({
          action: "resume",
          target: request.target,
          sessionId: "s",
          activityId: "a",
        })
      ).report.failure.code,
      "invalid-arguments",
    );

    await writeFile(
      clientDefinition,
      Buffer.concat([await readFile(clientDefinition), Buffer.from("\n")]),
    );
    const stale = fromWorkspace(selection, exact.recordCursor, taskId);
    assert.equal(stale.status, 0, stale.stderr);
    await writeFile(f.requestPath, stale.stdout);
    const rejected = f.cli(
      "--config",
      f.configPath,
      "--request",
      f.requestPath,
      "--start",
    );
    assert.equal(rejected.status, 2, rejected.stderr);
    const conflict = JSON.parse(rejected.stdout);
    assert.equal(conflict.issue.code, "definition-changed");
    assert.equal(conflict.definitionSha256, undefined);
    assert.equal(conflict.tasks, undefined);
    assert.equal(conflict.latestRecord, undefined);
    assert.equal(conflict.pending, undefined);
    assert.deepEqual(conflict.workspace.documents, []);
    const operations = await f.mcp({
      request_json: stale.stdout,
      workspace_context: "start",
    });
    assert.equal(operations.isError, true);
    assert.deepEqual(JSON.parse(operations.content[0].text), conflict);

    const { workspace: _empty, ...refused } = conflict;
    const readback = await f.mcpRequest(JSON.parse(stale.stdout));
    assert.equal(readback.failed, true);
    assert.deepEqual(readback.report, refused);
    assert.deepEqual(await f.cliRequest(JSON.parse(stale.stdout)), {
      status: 2,
      report: refused,
    });

    await writeFile(clientDefinition, "private-definition-content");
    const malformed = fromWorkspace(selection, exact.recordCursor, taskId);
    assert.equal(malformed.status, 2);
    assert.equal(malformed.stdout, "");
    assert.match(malformed.stderr, /invalid JSON/u);
    assert.doesNotMatch(malformed.stderr, /private/u);

    await rm(clientDefinition);
    await symlink(join(folder, path), clientDefinition);
    const linked = fromWorkspace(selection, exact.recordCursor, taskId);
    assert.equal(linked.status, 2);
    assert.equal(linked.stdout, "");
  }

  const originalConfig = await readFile(f.configPath, "utf8");
  const config = JSON.parse(originalConfig);
  config.semesters.Y1S1 = {
    root: "Other Semester",
    status: "past",
    modules: [target.module],
  };
  await writeFile(f.configPath, JSON.stringify(config));
  const duplicate = await f.mcp({
    workspace_context: "start",
    request_json: JSON.stringify({
      ...moduleRequest,
      target: {
        module: target.module,
        definitionSha256: module.definitionSha256,
      },
    }),
  });
  assert.equal(duplicate.isError, true);
  assert.equal(
    JSON.parse(duplicate.content[0].text).failure.code,
    "ambiguous-target",
  );
  await writeFile(f.configPath, originalConfig);

  for (const [path, text] of [
    [meetingNote, projectFiles[meetingNote]],
    [researchRecord, researchPrior],
    ["docs/20 Research Procedure.md", researchProcedure],
  ] as const) {
    assert.deepEqual(
      research.workspace.documents.find(
        (entry: { path: string }) => entry.path === path,
      ),
      { path, text, sha256: sha256(text) },
    );
  }
  assert.deepEqual(await readdir(f.stateRoot), []);
  assert.equal(
    await readFile(join(projectRoot, researchRecord), "utf8"),
    researchPrior,
  );

  const editedPath = "docs/20 Teaching Procedure.md";
  const structure = "docs/00 Structure and Naming.md";
  const modulePreferences = "70 Learning/templates/preferences.md";
  const localPreferences = "70 Learning/preferences.local.md";
  const researchProcedurePath = "docs/20 Research Procedure.md";
  const researchPreferences = "60 Templates/preferences.md";
  const stock = async (project: boolean, path: string) => {
    const scope = project ? "research-project/" : "";
    const template = path.replace(/\.md$/u, ".template.md");
    const body = await readFile(
      new URL(`../../../seed-templates/${scope}${template}`, import.meta.url),
      "utf8",
    );
    return project
      ? body.replaceAll("{{PROJECT_NAME}}", "Unavailable Project")
      : body.replaceAll("MODULE_CODE", target.module);
  };
  const moduleProcedure = await stock(false, editedPath);
  await rm(join(f.moduleRoot, localPreferences));
  for (const path of ["AGENTS.md", structure, editedPath, modulePreferences])
    await f.saveModule(path, await stock(false, path));
  for (const path of [
    "AGENTS.md",
    structure,
    researchProcedurePath,
    researchPreferences,
  ])
    await writeFile(join(projectRoot, path), await stock(true, path));

  for (const [request, procedurePath, procedure, included, omitted] of [
    [
      moduleRequest,
      editedPath,
      moduleProcedure,
      "### 7. Close out",
      "## Direct teaching",
    ],
    [
      researchRequest,
      researchProcedurePath,
      await stock(true, researchProcedurePath),
      "## Session closeout",
      "## Research promotion",
    ],
  ] as const) {
    const compact = (await start(request)).workspace;
    const documents = new Map(
      compact.documents.map((document: { path: string }) => [
        document.path,
        document,
      ]),
    );
    const selected = documents.get(procedurePath) as Record<string, string>;
    assert.deepEqual(compact.issues, []);
    assert.equal(selected.stock, true);
    assert.equal(selected.sha256, sha256(procedure));
    assert.equal(selected.text, undefined);
    assert(selected.excerpt);
    assert(selected.excerpt.includes(included));
    assert(!selected.excerpt?.includes(omitted));
    if (request === moduleRequest) {
      assert(selected.excerpt.includes("lecture-walkthrough.tex"));
      assert(selected.excerpt.includes("automatically create or update"));
    }
    const guide = documents.get(structure) as Record<string, string>;
    const guideText = await stock(request === researchRequest, structure);
    assert.equal(guide.stock, true);
    assert.equal(guide.sha256, sha256(guideText));
    assert(guide.excerpt);
    if (request === moduleRequest)
      assert(guide.excerpt.includes("## Files from any chat"));
    assert(
      guide.excerpt.includes(
        researchRequest === request ? "## Meeting layout" : "## Placing a file",
      ),
    );
    assert(
      selected.excerpt.length + guide.excerpt.length <
        (procedure.length + guideText.length) * 0.7,
    );
  }

  await f.saveModule(localPreferences, files[localPreferences]);
  const local = (await start(moduleRequest)).workspace;
  assert.deepEqual(
    local.documents.find(({ path }: { path: string }) => path === editedPath),
    {
      path: editedPath,
      text: moduleProcedure,
      sha256: sha256(moduleProcedure),
    },
  );
  await rm(join(f.moduleRoot, localPreferences));
  const drift = `${moduleProcedure} `;
  await f.saveModule(editedPath, drift);
  const edited = (await start(moduleRequest)).workspace;
  assert.deepEqual(
    edited.documents.find(({ path }: { path: string }) => path === editedPath),
    { path: editedPath, text: drift, sha256: sha256(drift) },
  );

  const large = "Retain the custom procedure.\n".repeat(1500);
  await f.saveModule(editedPath, large);
  const bounded = await start(moduleRequest);
  assert.deepEqual(
    bounded.workspace.documents.find(
      (entry: { path: string }) => entry.path === editedPath,
    ),
    {
      path: editedPath,
      sha256: sha256(large),
    },
  );
  assert.deepEqual(bounded.workspace.issues, [
    { path: editedPath, issue: "read-mounted" },
  ]);

  await rm(join(f.moduleRoot, editedPath));
  const privateSource = join(f.root, "outside-source.md");
  await writeFile(privateSource, "PRIVATE UNRELATED FILE");
  await symlink(privateSource, join(f.moduleRoot, editedPath));
  const refused = await start(moduleRequest);
  assert(!JSON.stringify(refused).includes("PRIVATE UNRELATED FILE"));
  assert.deepEqual(refused.workspace.issues, [
    { path: editedPath, issue: "unavailable" },
  ]);

  const wrongAction = {
    ...moduleRequest,
    action: "resume",
    sessionId: "s",
    activityId: "a",
  };
  const wrongCursor = {
    ...moduleRequest,
    recordCursor: researchRequest.recordCursor,
  };
  for (const request of [inspect, wrongAction, wrongCursor]) {
    const result = await f.mcp({
      request_json: JSON.stringify(request),
      workspace_context: "start",
    });
    assert.equal(result.isError, true);
    assert.equal(
      JSON.parse(result.content[0].text).failure.code,
      "invalid-arguments",
    );
  }

  await f.saveModule(source, sourceText);
  await f.saveModule(
    editedPath,
    "# Edited Teaching Procedure\n\nKeep this custom review in full.\n",
  );
  const composeHelper = join(clientRoot, "compose.mjs");
  await copyFile("skills/finish/scripts/compose.mjs", composeHelper);
  const configuredHelper = join(clientRoot, "configured.sh");
  await copyFile("skills/finish/scripts/configured.sh", configuredHelper);
  const selectedCli = join(clientRoot, "Selected Academic OS");
  await symlink(cliPath, selectedCli);
  const configured = (action: string, ...args: string[]) =>
    spawnSync(
      "/bin/bash",
      [configuredHelper, selectedCli, action, f.configPath, ...args],
      {
        cwd: clientRoot,
        encoding: "utf8",
        timeout: 4_000,
        env: { ...process.env, BASH_ENV: "" },
      },
    );
  const startupPath = join(f.root, "startup.json");
  const inputPath = join(f.root, "reviewed.json");
  const snapshot = join(f.root, "reviewed-files.json");
  const compose = (root: string, ...reviews: string[]) =>
    spawnSync(
      process.execPath,
      [composeHelper, root, startupPath, inputPath, ...reviews],
      {
        cwd: clientRoot,
        encoding: "utf8",
        timeout: 4_000,
      },
    );
  const researchSource = `20 Supervisor Meetings/${meeting}/Sources/Background.md`;
  const researchUnit = `20 Supervisor Meetings/${meeting}/10 Learning/01 Example`;
  const researchRegister = "00 Project Admin/30 Task Register.json";
  const map = "00 Project Admin/40 Research Map.json";
  const researchArtifacts = [
    { path: `${researchUnit}/Example.tex`, role: "walkthrough" },
    {
      path: `${researchUnit}/Example.pdf`,
      role: "walkthrough",
      inspected: true,
    },
  ];
  for (const path of [
    researchSource,
    ...researchArtifacts.map(({ path }) => path),
  ]) {
    await mkdir(dirname(join(projectRoot, path)), { recursive: true });
    await writeFile(
      join(projectRoot, path),
      path.endsWith(".pdf") ? "%PDF-1.4\n" : sourceText,
    );
  }
  await writeFile(
    join(projectRoot, "00 Project Admin/20 Source Register.json"),
    JSON.stringify({
      sources: [{ id: "example-source", local_file: researchSource }],
    }),
  );
  await writeFile(
    join(projectRoot, map),
    JSON.stringify({ threads: [{ key: "example-thread", meeting_work: [] }] }),
  );
  await writeFile(
    join(projectRoot, researchRegister),
    JSON.stringify({
      list_id: "research-list",
      tasks: [
        {
          task_id: "research-task",
          title: "Synthetic meeting",
          status: "open",
        },
      ],
    }),
  );
  const researchWithTask = { ...researchRequest, taskId: "research-task" };
  const walkthrough = "70 Learning/10 Lectures/01 Example/Implication";
  const pdfText = "%PDF-1.4\n";
  await f.saveModule(`${walkthrough}.tex`, sourceText);
  await f.saveModule(`${walkthrough}.pdf`, pdfText);
  const cases = [
    {
      root: f.moduleRoot,
      startup: module,
      inspect: moduleRequest,
      kind: "lecture",
      register: "00 Module Admin/30 Task Register.json",
      scope: { units: ["01 Example"] },
      sources: [
        { file: source, locator: "Section 1", sha256: sha256(sourceText) },
      ],
      artifacts: [
        {
          path: `${walkthrough}.tex`,
          role: "walkthrough",
          sha256: sha256(sourceText),
        },
        {
          path: `${walkthrough}.pdf`,
          role: "walkthrough",
          sha256: sha256(pdfText),
          inspected: true,
        },
      ],
    },
    {
      root: projectRoot,
      startup: await start(researchWithTask),
      inspect: researchWithTask,
      kind: "research-learning",
      register: researchRegister,
      scope: { thread: "example-thread", basis: "source" },
      sources: [
        {
          file: researchSource,
          locator: "Section 1",
          sourceId: "example-source",
          sha256: sha256(sourceText).toUpperCase(),
        },
      ],
      artifacts: researchArtifacts,
    },
  ];
  for (const [index, fixture] of cases.entries()) {
    const { root, startup, inspect: selection } = fixture;
    const date = index === 0 ? "2026-12-26" : "2026-12-27";
    const input = {
      sessionId: `compose-${index}`,
      activityId: "review-proof",
      date,
      kind: fixture.kind,
      title: "Reviewed proof",
      evidenceRef: `example:compose-${index}:review-proof:owner-finish`,
      actual: {
        kind: "measured",
        intervals: [
          {
            start: `${date}T09:05+08:00`,
            end: `${date}T09:13+08:00`,
            timezone: "Asia/Singapore",
            evidence: { source: "timer", ref: "first" },
          },
          {
            start: `${date}T10:40+08:00`,
            end: `${date}T10:50+08:00`,
            timezone: "Asia/Singapore",
            evidence: { source: "timer", ref: "second" },
          },
        ],
      },
      record: {
        scope: fixture.scope,
        status: "partial",
        covered: "Reviewed the first implication.",
        next: "Try the converse.",
        outstanding: ["The converse is open."],
        openTask: { listId: startup.tasks.listId, taskId: selection.taskId },
        sources: fixture.sources,
        artifacts: fixture.artifacts,
      },
    };
    await writeFile(inputPath, JSON.stringify(input));
    if ("researchProject" in startup.target) {
      await writeFile(
        startupPath,
        JSON.stringify({
          ...startup,
          target: { researchProject: "different-research-project" },
        }),
      );
      const mismatched = compose(root);
      assert.equal(mismatched.status, 2);
      assert.equal(mismatched.stdout, "");
      assert.match(mismatched.stderr, /target and cursor must match/u);
    }
    await writeFile(startupPath, JSON.stringify(startup));
    const reviews: string[] = [];
    if ("researchProject" in startup.target) {
      const unbound = compose(root);
      assert.equal(unbound.status, 2);
      assert.equal(unbound.stdout, "");
      assert.match(unbound.stderr, /reviewed SHA-256/u);
      const pdf = researchArtifacts.find(({ path }) => path.endsWith(".pdf"));
      assert(pdf);
      const reviewedPath = join(root, pdf.path);
      const original = await readFile(reviewedPath);
      const captured = spawnSync(
        process.execPath,
        [
          composeHelper,
          "--snapshot",
          root,
          researchSource,
          ...researchArtifacts.map(({ path }) => path),
        ],
        { encoding: "utf8", timeout: 4000 },
      );
      assert.equal(captured.status, 0, captured.stderr);
      await writeFile(snapshot, captured.stdout);
      reviews.push(snapshot);
      await writeFile(reviewedPath, "Different PDF after visual inspection");
      const changed = compose(root, ...reviews);
      assert.equal(changed.status, 2);
      assert.equal(changed.stdout, "");
      assert.match(changed.stderr, /record\.artifacts.*bytes changed/u);
      await writeFile(reviewedPath, original);
    }
    const result = compose(root, ...reviews);
    assert.equal(result.status, 0, result.stderr);
    const request = JSON.parse(result.stdout);
    assertNoStoragePaths(request, f.root);
    assert.deepEqual(request.record.scope, {
      ...input.record.scope,
      ...selection.recordCursor,
    });
    assert.deepEqual(request.record.openTask, input.record.openTask);
    assert.deepEqual(request.actual, input.actual);
    assert.equal(request.record.sources[0].sha256, sha256(sourceText));
    assert.equal(
      request.record.sources[0].sourceId,
      index === 0 ? undefined : "example-source",
    );

    if (index === 0) {
      const expectRefusal = (pattern: RegExp) => {
        const refused = compose(root);
        assert.equal(refused.status, 2, refused.stderr);
        assert.equal(refused.stdout, "");
        assert.match(refused.stderr, pattern);
        assert(!refused.stderr.includes(f.root));
      };
      await writeFile(
        startupPath,
        JSON.stringify({
          ...startup,
          workspace: { cursor: { area: "10 Lectures", target: "Other unit" } },
        }),
      );
      expectRefusal(/walkthrough/u);
      await writeFile(startupPath, JSON.stringify(startup));
      await writeFile(
        inputPath,
        JSON.stringify(input).replace(
          '"status":"partial"',
          '"status":"complete","status":"partial"',
        ),
      );
      expectRefusal(/Reviewed inputs.*unique keys/u);
      await writeFile(
        startupPath,
        JSON.stringify({ ...startup, workspace: undefined }),
      );
      await writeFile(inputPath, JSON.stringify(input));
      expectRefusal(/successful Finish startup report/u);
      const home = join(root, records);
      const displaced = join(root, "Displaced records");
      await rename(home, displaced);
      await symlink(displaced, home);
      const linked = await start(selection);
      await writeFile(startupPath, JSON.stringify(linked));
      expectRefusal(/Prior record.*resolve/u);
      assert.equal(linked.latestRecord, undefined);
      assert(
        linked.observations.some(
          ({ code }: { code: string }) => code === "prior-record-unavailable",
        ),
      );
      await rm(home);
      await rename(displaced, home);
      await writeFile(startupPath, JSON.stringify(startup));

      const priorPath = join(root, startup.latestRecord.path);
      const priorBytes = await readFile(priorPath);
      await writeFile(priorPath, "Changed prior record.");
      expectRefusal(/Prior record.*bytes changed/u);
      await writeFile(priorPath, priorBytes);

      const definitionPath = join(
        root,
        "00 Module Admin/10 Module Definition.json",
      );
      const definitionBytes = await readFile(definitionPath);
      await writeFile(
        definitionPath,
        Buffer.concat([definitionBytes, Buffer.from(" ")]),
      );
      expectRefusal(/Definition.*bytes changed/u);
      await writeFile(definitionPath, definitionBytes);

      await f.saveModule(source, "Changed source byte.");
      expectRefusal(/record\.sources\[0\].*bytes changed/u);
      await rm(join(root, source));
      expectRefusal(/record\.sources\[0\].*reopen the ordinary mounted file/u);
      await symlink(privateSource, join(root, source));
      expectRefusal(/record\.sources\[0\].*reopen the ordinary mounted file/u);
      await rm(join(root, source));
      await f.saveModule(source, sourceText);
      await writeFile(
        inputPath,
        JSON.stringify({
          ...input,
          record: {
            ...input.record,
            sources: [{ file: "../outside-source.md", locator: "Section 1" }],
          },
        }),
      );
      expectRefusal(/record\.sources\[0\].*relative to the academic root/u);
      await writeFile(inputPath, JSON.stringify(input));
      assert.equal(compose(root).stdout, result.stdout);
      assert.deepEqual(await readdir(f.stateRoot), []);
    }

    const registerPath = join(root, fixture.register);
    const before = sha256(await readFile(registerPath, "utf8"));
    const inspectPath = join(clientRoot, `inspect ${index}.json`);
    const startPath = join(clientRoot, `start ${index}.json`);
    const startArgs = [
      root,
      JSON.stringify(selection.recordCursor),
      inspectPath,
      startPath,
      selection.taskId,
    ];
    const launched = configured("start", ...startArgs);
    assert.equal(launched.status, 0, launched.stderr);
    const [summary, ...documents] = launched.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(summary.outcome, "inspected");
    const retained = JSON.parse(await readFile(startPath, "utf8"));
    assert.deepEqual(retained, await startInOperations(selection));
    assert.deepEqual(documents, retained.workspace.documents);
    for (const path of [inspectPath, startPath]) {
      assert.equal((await lstat(path)).mode & 0o777, 0o600);
    }
    if (index === 0) {
      const occupied = configured(
        "start",
        ...startArgs.slice(0, 2),
        join(clientRoot, "unopened.json"),
        startPath,
        selection.taskId,
      );
      assert.equal(occupied.status, 2);
      assert.equal(occupied.stdout, "");
      assert.match(occupied.stderr, /fresh private output path/u);
      assert.deepEqual(JSON.parse(await readFile(startPath, "utf8")), retained);
    }

    const requestOutput = join(clientRoot, `commit request ${index}.json`);
    const reportOutput = join(clientRoot, `commit report ${index}.json`);
    const throughOperations =
      index === 0 ? undefined : (await f.mcpRequest(request)).report;
    const savedCommit = configured(
      "commit",
      root,
      startPath,
      inputPath,
      requestOutput,
      reportOutput,
      ...reviews,
    );
    assert.equal(savedCommit.status, 0, savedCommit.stderr);
    assert.deepEqual(
      JSON.parse(await readFile(requestOutput, "utf8")),
      request,
    );
    const throughCli = JSON.parse(await readFile(reportOutput, "utf8"));
    assert.deepEqual(
      JSON.parse(savedCommit.stdout).receipt.record,
      throughCli.receipt.record,
    );
    const applied = throughOperations ?? throughCli;
    assert.equal(applied.outcome, "applied", JSON.stringify(applied));
    const replay =
      throughOperations === undefined
        ? (await f.mcpRequest(request)).report
        : throughCli;
    assert.deepEqual(replay.receipt.record, applied.receipt.record);
    assert.equal(replay.receipt.taskLink, undefined);
    assert.equal(replay.clock, undefined);
    const readback = join(clientRoot, `readback ${index}.json`);
    const verified = configured("verify", root, reportOutput, readback);
    assert.equal(verified.status, 0, verified.stderr);
    const after = JSON.parse(await readFile(readback, "utf8"));
    assert.deepEqual(
      JSON.parse(await readFile(`${readback}.inspect.json`, "utf8")),
      {
        ...JSON.parse(await readFile(inspectPath, "utf8")),
        sessionId: input.sessionId,
      },
    );
    assert.deepEqual(
      JSON.parse(verified.stdout).latestRecord,
      after.latestRecord,
    );
    assert.equal(after.outcome, "inspected");
    assert.deepEqual(after.target, startup.target);
    assert.equal(after.latestRecord.path, applied.receipt.record.path);
    assert.equal(after.latestRecord.sha256, applied.receipt.record.sha256);
    assert.equal(after.tasks.entries[0].taskId, selection.taskId);
    assert.equal(after.tasks.entries[0].status, "open");
    assert.deepEqual(after.effort.measuredMinutes, 18);
    assert.equal(sha256(await readFile(registerPath, "utf8")), before);
    const saved = await readFile(
      join(root, applied.receipt.record.path),
      "utf8",
    );
    assert.equal(sha256(saved), applied.receipt.record.sha256);
    assert(saved.includes(JSON.stringify(input.record.openTask)));
    if (index === 0) {
      const published = join(root, applied.receipt.record.path);
      for (const collision of [
        configured(
          "commit",
          root,
          startPath,
          inputPath,
          join(clientRoot, "blocked request"),
          reportOutput,
          ...reviews,
        ),
        configured("verify", root, reportOutput, readback),
        configured(
          "verify",
          root,
          requestOutput,
          reportOutput,
          join(clientRoot, "unexpected action"),
        ),
      ]) {
        assert.equal(collision.status, 2);
        assert.equal(collision.stdout, "");
      }
      assert.deepEqual(
        JSON.parse(await readFile(reportOutput, "utf8")),
        throughCli,
      );
      assert.deepEqual(JSON.parse(await readFile(readback, "utf8")), after);
      const wrong = join(clientRoot, "contradictory report.json");
      for (const [name, change] of Object.entries({
        session: { sessionId: "other-session" },
        cursor: {
          selection: {
            ...throughCli.receipt.selection,
            recordCursor: { area: "20 Tutorials", target: "Different work" },
          },
        },
      })) {
        await writeFile(
          wrong,
          JSON.stringify({
            ...throughCli,
            receipt: { ...throughCli.receipt, ...change },
          }),
        );
        const mismatch = configured(
          "verify",
          root,
          wrong,
          join(clientRoot, `unverified-${name}.json`),
        );
        assert.equal(mismatch.status, 2, mismatch.stderr);
        assert.match(mismatch.stderr, /matching.*receipt/u);
      }
      await writeFile(published, `${saved}\n`);
      const stale = configured(
        "verify",
        root,
        reportOutput,
        join(clientRoot, "unread changed record.json"),
      );
      assert.equal(stale.status, 2);
      assert.equal(stale.stdout, "");
      assert.match(stale.stderr, /Published record.*bytes changed/u);
      await writeFile(published, saved);

      const definition = join(
        root,
        "00 Module Admin/10 Module Definition.json",
      );
      const original = await readFile(definition, "utf8");
      await writeFile(definition, `${original}\n`);
      const driftedReadback = join(clientRoot, "definition drift.json");
      const drifted = configured("verify", root, reportOutput, driftedReadback);
      assert.equal(drifted.status, 2, drifted.stderr);
      assert.equal(drifted.stdout, "");
      assert.match(drifted.stderr, /Definition.*bytes changed/u);
      await writeFile(definition, original);

      const resumed = await start(selection);
      await writeFile(startupPath, JSON.stringify(resumed));
      const next = "Prove the converse without hints.";
      await writeFile(
        inputPath,
        JSON.stringify({
          ...input,
          activityId: "continue-proof",
          actual: undefined,
          evidenceRef: "example:continue-proof:owner-finish",
          record: { ...input.record, covered: "Tried the converse.", next },
        }),
      );
      const followUp = compose(root);
      assert.equal(followUp.status, 0, followUp.stderr);
      const continuation = JSON.parse(followUp.stdout);
      const second = (await f.mcpRequest(continuation)).report;
      assert.equal(second.outcome, "applied");
      const third = await start(selection);
      assert.equal(third.latestRecord?.next, next);
      assert.equal(
        continuation.record.priorRecordSha256,
        applied.receipt.record.sha256,
      );
      await writeFile(startupPath, JSON.stringify(third));
      const repeated = compose(root);
      assert.equal(repeated.status, 0, repeated.stderr);
      assert.deepEqual(JSON.parse(repeated.stdout), continuation);
      assert.equal(third.latestRecord.sha256, second.receipt.record.sha256);
      assert.equal(third.effort.unknownCount, 1);
      assert.equal(third.effort.measuredMinutes, 18);
      assert.equal(await readFile(published, "utf8"), saved);
      assert.equal(sha256(await readFile(registerPath, "utf8")), before);
    }
  }
});
