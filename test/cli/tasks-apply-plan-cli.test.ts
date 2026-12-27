import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { promisify } from "node:util";
import { taskRegisterPath } from "../../src/contract/task-register.js";
import {
  taskExecutionPlanDigest,
  taskExecutionSnapshot,
} from "../../src/tasks/task-execution-plan.js";
import type { TaskExecutionPlan } from "../../src/tasks/task-execution-types.js";
import {
  createFileTaskOperationJournal,
  findTaskCreationSource,
} from "../../src/tasks/task-operation-journal-file.js";
import { writeTaskModuleDefinition } from "../fixtures/task-register.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});
const preload = new URL("../support/fake-tasks-preload.js", import.meta.url)
  .href;

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "academic-os-exact-plan-"));
  roots.push(root);
  const driveMount = join(root, "Drive"),
    stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Semester", "MH2100");
  await mkdir(join(moduleRoot, "00 Module Admin"), { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  const registerPath = join(moduleRoot, taskRegisterPath);
  await writeTaskModuleDefinition(moduleRoot, "MH2100");
  await writeFile(registerPath, '{"list_id":"fixture-list","tasks":[]}\n');
  const configPath = join(root, "config.json");
  await writeFile(
    configPath,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Semester", status: "active", modules: ["MH2100"] },
      },
      tasks: {
        credentials: {
          scheduledRead: join(root, "read-fixture.json"),
          interactiveWrite: join(root, "write-fixture.json"),
        },
      },
    }),
  );
  const providerPath = join(root, "provider.json"),
    planPath = join(root, "plan.json");
  await writeFile(
    providerPath,
    JSON.stringify({
      lists: [{ id: "fixture-list", title: "MH2100" }],
      tasks: { "fixture-list": [] },
    }),
  );
  const plan = {
    schemaVersion: 1,
    operationId: "fixture-operation",
    target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
    listId: "fixture-list",
    expectedSnapshot: taskExecutionSnapshot([]),
    operation: {
      name: "create",
      title: "Fixture work",
      provenance: { source: "fixture-source" },
    },
    sourceOccurrenceId: "fixture-occurrence",
    policyVersion: "fixture-policy-1",
  };
  await writeFile(planPath, JSON.stringify(plan));
  const run = (...args: string[]) =>
    runCliWithEnvironment(
      {
        ACADEMIC_OS_FAKE_TASKS_STATE: providerPath,
        NODE_OPTIONS: `--import=${preload}`,
      },
      "tasks",
      ...args,
      "--config",
      configPath,
      "--json",
    );
  return {
    root,
    stateRoot,
    configPath,
    registerPath,
    providerPath,
    planPath,
    plan,
    run,
  };
}

test("exact-plan CLI discovery advertises its timing and reconciliation inputs", async () => {
  const index = await runCli(
    "capabilities",
    "index",
    "--action",
    "tasks apply-plan",
    "--json",
  );
  assert.equal(index.exitCode, 0, index.stdout + index.stderr);
  const [action] = JSON.parse(index.stdout).actions;
  const missing = await runCli("tasks", "apply-plan", "--json");
  assert.equal(missing.exitCode, 2, missing.stdout + missing.stderr);
  assert.deepEqual(action.usage, [JSON.parse(missing.stdout).error.message]);
  for (const flag of ["--plan", "--timing", "--reconcile-create"]) {
    assert.ok(action.invocation.includes(flag), flag);
    assert.ok(action.options?.[flag], flag);
  }
});

test("exact-plan CLI rejects ambiguous or malformed JSON before any Task observation", async (t) => {
  const timing =
    '{"actual":{"kind":"reported","date":"2026-10-29","timezone":"Asia/Singapore","minutes":30,"ownerTurn":"reference"}}';
  for (const [flag, document, message] of [
    [
      "--plan",
      '"operationId":"other","operationId":"fixture-operation"',
      "The task plan must be a readable JSON document.",
    ],
    [
      "--plan",
      '"operationId":"\uFFFD"',
      "The task plan must be a readable JSON document.",
    ],
    [
      "--timing",
      timing.replace("reference", "\uFFFD"),
      "Supply the --timing file with valid Finish kind, workload, plan or actual fields.",
    ],
    [
      "--timing",
      '{"workload":1,"workload":2}',
      "Supply the --timing file with valid Finish kind, workload, plan or actual fields.",
    ],
    [
      "--reconcile-create",
      '{"taskId":"other","taskId":"created-1","ownerRef":"reference"}',
      "The create reconciliation file needs the exact taskId and ownerRef.",
    ],
    [
      "--reconcile-create",
      '{"taskId":"created-1","ownerRef":"other","ownerRef":"reference"}',
      "The create reconciliation file needs the exact taskId and ownerRef.",
    ],
    [
      "--reconcile-create",
      '{"taskId":"created-1","ownerRef":"\uFFFD"}',
      "The create reconciliation file needs the exact taskId and ownerRef.",
    ],
  ] as const) {
    const invalidUtf8 = document.includes("\uFFFD");
    await t.test(
      flag + (invalidUtf8 ? " invalid UTF-8" : " duplicate key"),
      async () => {
        const f = await fixture();
        const path =
          flag === "--plan" ? f.planPath : join(f.root, "optional.json");
        const source =
          flag === "--plan"
            ? JSON.stringify(f.plan).replace(
                '"operationId":"fixture-operation"',
                document,
              )
            : document;
        const bytes = Buffer.from(source, "utf8");
        if (invalidUtf8) bytes[bytes.indexOf("\uFFFD")] = 0xff;
        await writeFile(path, bytes);
        const providerBefore = await readFile(f.providerPath);
        const result = await f.run(
          "apply-plan",
          "--plan",
          f.planPath,
          ...(flag === "--plan" ? [] : [flag, path]),
        );
        assert.equal(result.exitCode, 2, result.stdout + result.stderr);
        const { error } = JSON.parse(result.stdout);
        assert.equal(error?.code, "invalid-arguments", result.stdout);
        assert.equal(error.message, message);
        assert.deepEqual(await readFile(f.providerPath), providerBefore);
        assert.deepEqual(await readdir(f.stateRoot), []);
      },
    );
  }
});

test("exact-plan CLI surfaces pre-write configuration and Definition failures", async () => {
  const f = await fixture();
  const providerBefore = await readFile(f.providerPath);
  const configBefore = await readFile(f.configPath);
  await writeFile(f.configPath, "{");
  const invalid = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(invalid.exitCode, 2, invalid.stdout + invalid.stderr);
  const { error } = JSON.parse(invalid.stdout);
  assert.equal(error?.code, "invalid-config", invalid.stdout);
  assert.match(error.message, /cohort configuration/u);
  assert(!invalid.stdout.includes(f.configPath));

  await writeFile(f.configPath, configBefore);
  await writeFile(
    join(
      f.root,
      "Drive",
      "Semester",
      "MH2100",
      "00 Module Admin",
      "10 Module Definition.json",
    ),
    "{}",
  );
  const wrongDefinition = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(
    wrongDefinition.exitCode,
    2,
    wrongDefinition.stdout + wrongDefinition.stderr,
  );
  const conflict = JSON.parse(wrongDefinition.stdout);
  assert.equal(conflict.outcome, "conflict");
  assert.equal(conflict.code, "invalid-definition");
  assert.match(conflict.next, /mounted Definition/u);
  assert.deepEqual(await readFile(f.providerPath), providerBefore);
  assert.deepEqual(await readdir(f.stateRoot), []);
});

test("compiled exact-plan CLI persists identity/provenance, refreshes its receipt and replays without duplicate effects", async () => {
  const f = await fixture();
  const first = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(first.exitCode, 2, first.stdout + first.stderr);
  const firstReport = JSON.parse(first.stdout);
  assert.equal(firstReport.code, "native-clock-pending");
  assert.equal(firstReport.registerFresh, true);
  const repeat = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(repeat.exitCode, 2, repeat.stdout + repeat.stderr);
  const repeatReport = JSON.parse(repeat.stdout);
  assert.equal(repeatReport.code, "native-clock-pending");
  assert.equal(repeatReport.taskId, firstReport.taskId);
  assert.equal(
    repeatReport.timing.receipt.digest,
    firstReport.timing.receipt.digest,
  );
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(provider.tasks["fixture-list"].length, 1);
  assert.equal(
    provider.requests.filter((r: { method: string }) => r.method === "POST")
      .length,
    1,
  );
  const register = await readFile(f.registerPath, "utf8");
  assert.match(register, /"task_id": "created-1"/u);
  assert.match(register, /"source": "fixture-source"/u);
  assert.doesNotMatch(register, /"notes":/u);
  const status = await f.run("status");
  assert.equal(status.exitCode, 0, status.stdout + status.stderr);
  const receipt = JSON.parse(status.stdout).targets[0].receipt;
  assert.equal(receipt.freshness, "fresh");
  assert.match(receipt.generation, /^[a-f0-9]{64}$/u);
  const providerAfterStatus = JSON.parse(
    await readFile(f.providerPath, "utf8"),
  );
  assert.deepEqual(providerAfterStatus.requests, provider.requests);
});

test("compiled plan refuses changed owner state and unknown fields with zero provider writes", async () => {
  const f = await fixture();
  await writeFile(
    f.providerPath,
    JSON.stringify({
      lists: [],
      tasks: {
        "fixture-list": [
          { id: "owner-task", title: "Owner edit", status: "needsAction" },
        ],
      },
    }),
  );
  const changed = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(changed.exitCode, 2);
  assert.equal(JSON.parse(changed.stdout).outcome, "conflict");
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(
    provider.requests.filter((r: { method: string }) => r.method !== "GET")
      .length,
    0,
  );
  await writeFile(
    f.planPath,
    JSON.stringify({
      ...f.plan,
      operation: { ...f.plan.operation, description: "Unsupported field" },
    }),
  );
  const described = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(described.exitCode, 2);
  const after = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.deepEqual(after.requests, provider.requests);
});

test("exact create preserves date and notes as scaffolding while native placement stays pending", async () => {
  const f = await fixture();
  await writeFile(
    f.planPath,
    JSON.stringify({
      ...f.plan,
      operation: {
        ...f.plan.operation,
        doDate: "2026-10-29",
        notes: "Verified notes",
      },
    }),
  );
  const result = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.code, "native-clock-pending");
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  const [task] = provider.tasks[f.plan.listId];
  assert.equal(task.due, "2026-10-29T00:00:00.000Z");
  assert.equal(task.notes, "Verified notes");
  assert.equal(report.register.providerSnapshot, taskExecutionSnapshot([task]));
  const register = JSON.parse(await readFile(f.registerPath, "utf8"));
  assert.equal(register.tasks[0].do_date, "2026-10-29");
  assert.equal(register.tasks[0].notes, "Verified notes");
  assert.equal(
    provider.requests.filter(
      (request: { method: string }) => request.method === "POST",
    ).length,
    1,
  );

  const timing = report.timing;
  const requestPath = join(f.root, "clock-request.json");
  const invokeClock = async (request: unknown) => {
    await writeFile(requestPath, JSON.stringify(request));
    return runCliWithEnvironment(
      {
        ACADEMIC_OS_FAKE_TASKS_STATE: f.providerPath,
        NODE_OPTIONS: `--import=${preload}`,
      },
      "finish",
      "--config",
      f.configPath,
      "--request",
      requestPath,
      "--json",
    );
  };
  const request = {
    action: "clock",
    target: timing.target,
    sessionId: timing.receipt.sessionId,
    activityId: timing.receipt.activityId,
    digest: timing.receipt.digest,
    slot: 0,
    taskId: report.taskId,
    source: "computer-use",
    observedAt: new Date().toISOString(),
    nonrecurring: true,
    interval: {
      start: "2026-10-29T09:00+08:00",
      end: "2026-10-29T09:30+08:00",
      timezone: "Asia/Singapore",
    },
  };
  const prepared = await invokeClock({
    ...request,
    stage: "prepare",
    before: null,
  });
  const binding = JSON.parse(prepared.stdout).clock?.slots[0]?.binding;
  assert.ok(binding, prepared.stdout + prepared.stderr);
  const witnessed = await invokeClock({
    ...request,
    stage: "witness",
    binding,
    observedAt: new Date().toISOString(),
  });
  assert.equal(witnessed.exitCode, 0, witnessed.stdout + witnessed.stderr);
  const replay = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(replay.exitCode, 0, replay.stdout + replay.stderr);
  const witnessedReport = JSON.parse(replay.stdout);
  assert.equal(witnessedReport.timing.clock.state, "witnessed");
  assert.equal(witnessedReport.timing.clock.slots[0].current, false);
  assert.equal(witnessedReport.taskId, report.taskId);
  assert.equal(
    JSON.parse(await readFile(f.providerPath, "utf8")).requests.filter(
      ({ method }: { method: string }) => method !== "GET",
    ).length,
    1,
  );
});

test("Module plans refuse first completion sends and reconcile a matching historic send", async () => {
  const f = await fixture();
  const task = {
    id: "existing",
    title: "Existing work",
    status: "needsAction" as const,
  };
  const provider = {
    lists: [{ id: f.plan.listId, title: "MH2100" }],
    tasks: { [f.plan.listId]: [task] },
  };
  await writeFile(f.providerPath, JSON.stringify(provider));
  await writeFile(
    f.registerPath,
    JSON.stringify({
      list_id: f.plan.listId,
      tasks: [{ task_id: task.id, title: task.title, status: "open" }],
    }),
  );
  const plan: TaskExecutionPlan = {
    schemaVersion: 1,
    operationId: "historic-completion",
    target: { kind: "module", key: "Y2S1/MH2100", title: "MH2100" },
    listId: f.plan.listId,
    expectedSnapshot: taskExecutionSnapshot([task]),
    operation: { name: "complete", taskId: task.id },
    policyVersion: "historic-policy",
  };
  await writeFile(f.planPath, JSON.stringify(plan));
  const invoke = () => f.run("apply-plan", "--plan", f.planPath);
  const scope = { operationId: plan.operationId, listId: plan.listId };
  const journal = createFileTaskOperationJournal(f.stateRoot);
  const prepared = {
    schemaVersion: 1 as const,
    plan,
    planDigest: taskExecutionPlanDigest(plan),
    phase: "prepared" as const,
    taskId: task.id,
  };
  for (const existing of [undefined, prepared]) {
    if (existing)
      await journal.withOwner(scope, (session) => session.write(existing));
    const refused = await invoke();
    assert.equal(refused.exitCode, 2, refused.stdout + refused.stderr);
    assert.equal(
      JSON.parse(refused.stdout).code,
      "module-completion-requires-direct",
    );
    assert.equal(
      JSON.parse(await readFile(f.providerPath, "utf8")).requests,
      undefined,
    );
    assert.deepEqual(
      await journal.withOwner(scope, (session) => session.read()),
      existing,
    );
  }
  await journal.withOwner(scope, (session) =>
    session.write({ ...prepared, phase: "uncertain" }),
  );
  const unmatched = await invoke();
  assert.equal(unmatched.exitCode, 2);
  assert.equal(JSON.parse(unmatched.stdout).code, "readback-conflict");
  const before = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.ok(before.requests.length > 0);
  assert.ok(
    before.requests.every((r: { method: string }) => r.method === "GET"),
  );
  before.tasks[plan.listId][0].status = "completed";
  await writeFile(f.providerPath, JSON.stringify(before));

  for (const _ of [1, 2]) {
    const reconciled = await invoke();
    assert.equal(reconciled.exitCode, 0, reconciled.stdout + reconciled.stderr);
    assert.equal(JSON.parse(reconciled.stdout).outcome, "applied");
  }
  const after = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.ok(
    after.requests.every((r: { method: string }) => r.method === "GET"),
  );
  assert.match(
    await readFile(f.registerPath, "utf8"),
    /"status": "completed"/u,
  );
  assert.equal(
    (await journal.withOwner(scope, (session) => session.read()))?.phase,
    "applied",
  );
});

test("unobserved status is read-only and creates no receipt, journal or lifecycle files", async () => {
  const f = await fixture();
  const before = await readdir(f.stateRoot);
  const result = await f.run("status");
  assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).targets[0].outcome, "unobserved");
  assert.deepEqual(await readdir(f.stateRoot), before);
  assert.deepEqual(
    JSON.parse(await readFile(f.providerPath, "utf8")).requests,
    undefined,
  );
});

test("explicit owner dismissal blocks replacement creation without mutating the provider", async () => {
  const f = await fixture();
  const decisionPath = join(f.root, "owner-decision.json");
  await writeFile(
    decisionPath,
    JSON.stringify({
      target: { kind: "module", key: "Y2S1/MH2100" },
      occurrenceId: "fixture-occurrence",
      source: { kind: "source-occurrence", id: "fixture-occurrence" },
      disposition: "owner-dismissed",
      recordedAt: "2026-10-27T00:00:00.000Z",
      evidenceRef: "fixture-owner-decision",
      providers: [],
    }),
  );
  const recorded = await f.run("record-lifecycle", "--decision", decisionPath);
  assert.equal(recorded.exitCode, 0, recorded.stdout + recorded.stderr);
  const before = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.deepEqual(before.requests, undefined);
  const result = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).code, "owner-dismissed");
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(
    (provider.requests ?? []).filter(
      (r: { method: string }) => r.method !== "GET",
    ).length,
    0,
  );
});

test("configured lifecycle recording failure preserves known remote identity and recovers without resending", async () => {
  const f = await fixture();
  const lifecyclePath = join(f.stateRoot, "task-lifecycle.json");
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  provider.taskAfterCreateCorruptFile = lifecyclePath;
  await writeFile(f.providerPath, JSON.stringify(provider));
  const first = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(first.exitCode, 2, first.stdout + first.stderr);
  const uncertain = JSON.parse(first.stdout);
  assert.equal(uncertain.outcome, "uncertain");
  assert.equal(uncertain.taskId, "created-1");
  assert.equal(uncertain.code, "local-recording-unverified");
  const accepted = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(
    accepted.requests.filter(
      (request: { method: string }) => request.method === "POST",
    ).length,
    1,
  );
  await rm(lifecyclePath);
  delete accepted.taskAfterCreateCorruptFile;
  await writeFile(f.providerPath, JSON.stringify(accepted));
  const recovered = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(recovered.exitCode, 2, recovered.stdout + recovered.stderr);
  assert.equal(JSON.parse(recovered.stdout).code, "native-clock-pending");
  assert.equal(JSON.parse(recovered.stdout).taskId, "created-1");
  const final = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(
    final.requests.filter(
      (request: { method: string }) => request.method === "POST",
    ).length,
    1,
  );
  assert.match(
    await readFile(f.registerPath, "utf8"),
    /"source": "fixture-source"/u,
  );
});

test("known-ID create retains its identity and refuses conflicting status after another client completes it", async () => {
  const f = await fixture();
  const provider = JSON.parse(await readFile(f.providerPath, "utf8"));
  provider.taskReadbackFailures = ["fixture-list"];
  await writeFile(f.providerPath, JSON.stringify(provider));
  const first = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(JSON.parse(first.stdout).outcome, "uncertain", first.stdout);
  assert.equal(JSON.parse(first.stdout).taskId, "created-1");
  const refreshed = await f.run("refresh");
  assert.equal(refreshed.exitCode, 0, refreshed.stdout);
  const current = JSON.parse(await readFile(f.providerPath, "utf8"));
  delete current.taskReadbackFailures;
  await writeFile(f.providerPath, JSON.stringify(current));
  const native = await promisify(execFile)(
    process.execPath,
    [
      "--import",
      preload,
      "--input-type=module",
      "--eval",
      `
      import { createGoogleTaskOperationWriter } from ${JSON.stringify(new URL("../../src/tasks/google-tasks-client.js", import.meta.url).href)};
      const writer = createGoogleTaskOperationWriter(process.argv[1]);
      await writer.patchTask({listId:"fixture-list",taskId:"created-1",patch:{status:"completed"}});
      process.stdout.write(JSON.stringify(await writer.readTask({listId:"fixture-list",taskId:"created-1"})));`,
      join(f.root, "write-fixture.json"),
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: "",
        ACADEMIC_OS_FAKE_TASKS_STATE: f.providerPath,
      },
    },
  );
  assert.equal(JSON.parse(native.stdout).status, "completed");
  const source = await findTaskCreationSource(f.stateRoot, {
    target: { kind: "module", key: f.plan.target.key },
    listId: f.plan.listId,
    taskId: "created-1",
  });
  assert.equal(source?.sourceOccurrenceId, "fixture-occurrence");
  const decisionPath = join(f.root, "native-completion-receipt.json");
  await writeFile(
    decisionPath,
    JSON.stringify({
      target: { kind: f.plan.target.kind, key: f.plan.target.key },
      occurrenceId: source?.sourceOccurrenceId,
      source: { kind: "source-occurrence", id: source?.sourceOccurrenceId },
      disposition: "completed",
      recordedAt: new Date().toISOString(),
      evidenceRef: "fixture-external-native-same-id-readback",
      providers: [
        {
          canonical: { listId: "fixture-list", taskId: "created-1" },
          aliases: [],
        },
      ],
    }),
  );
  const completed = await f.run("record-lifecycle", "--decision", decisionPath);
  assert.equal(completed.exitCode, 0, completed.stdout + completed.stderr);
  const recovered = await f.run("apply-plan", "--plan", f.planPath);
  assert.equal(recovered.exitCode, 2, recovered.stdout + recovered.stderr);
  assert.equal(JSON.parse(recovered.stdout).code, "readback-conflict");
  assert.equal(JSON.parse(recovered.stdout).taskId, "created-1");
  assert.equal(
    (
      await findTaskCreationSource(f.stateRoot, {
        target: { kind: "module", key: f.plan.target.key },
        listId: f.plan.listId,
        taskId: "created-1",
      })
    )?.sourceOccurrenceId,
    "fixture-occurrence",
  );
  const state = JSON.parse(
    await readFile(join(f.stateRoot, "task-lifecycle.json"), "utf8"),
  );
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].occurrenceId, "fixture-occurrence");
  assert.equal(state.entries[0].disposition, "completed");
  const final = JSON.parse(await readFile(f.providerPath, "utf8"));
  assert.equal(
    final.requests.filter(
      (request: { method: string }) => request.method === "POST",
    ).length,
    1,
  );
  assert.equal(
    final.requests.filter(
      (request: { method: string }) => request.method === "PATCH",
    ).length,
    1,
  );
});
