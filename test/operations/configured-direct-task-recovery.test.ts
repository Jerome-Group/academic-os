import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, type TestContext, test } from "node:test";
import { promisify } from "node:util";
import { taskRegisterPath } from "../../src/contract/task-register.js";
import {
  taskTimingActivity,
  taskTimingSession,
} from "../../src/finish/task-timing-handoff.js";
import { configuredTaskRecoveryStore } from "../../src/tasks/configured-task-recovery.js";
import { createFileTaskRefreshReceiptStore } from "../../src/tasks/file-task-refresh-receipt-store.js";
import { createModuleTaskRegisterStore } from "../../src/tasks/module-task-register-store.js";
import { createResearchTaskRegisterStore } from "../../src/tasks/research-task-register-store.js";
import { readTaskOperationRecord } from "../../src/tasks/task-operation-journal-file.js";
import { taskRegisterGeneration } from "../../src/tasks/task-refresh-receipt.js";
import { writeTaskModuleDefinition } from "../fixtures/task-register.js";

const execute = promisify(execFile);
const taskId = "provider-task";
const completionTime = "2026-08-27T03:00:00Z";
const original = {
  id: taskId,
  title: "Previously observed work",
  status: "needsAction",
};
const changedTitle = "Changed title";
const second = {
  id: "second-task",
  title: "Another task",
  assignmentInfo: {
    surfaceType: "DOCUMENT",
    driveResourceInfo: { driveFileId: "fixture-document" },
  },
};

async function fixture(
  t: TestContext,
  kind: "module" | "research-project",
  options: { stale?: boolean; completed?: boolean; unreadable?: boolean } = {},
) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "aos-direct-recovery-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const configPath = join(root, "config.json");
  const providerPath = join(root, "provider.json");
  const moduleRoot = join(driveMount, "Semester", "MH2100");
  const researchRoot = join(driveMount, "Research", "Fixture project");
  const listId = "fixture-list";
  const target =
    kind === "module"
      ? { kind, key: "Y1S1/MH2100", title: "MH2100" }
      : { kind, key: "fixture", title: "Fixture project" };
  const parent = options.completed
    ? { ...original, status: "completed", completed: completionTime }
    : original;
  const originalRegister = {
    list_id: listId,
    tasks: [
      {
        task_id: taskId,
        status: options.completed ? "completed" : "open",
        title: options.stale ? "Older register title" : original.title,
      },
    ],
  };
  const authorityPath =
    kind === "module"
      ? join(moduleRoot, taskRegisterPath)
      : join(researchRoot, "00 Project Admin/30 Task Register.json");
  await mkdir(dirname(authorityPath), { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  if (kind === "module") {
    await writeTaskModuleDefinition(moduleRoot, target.title);
  } else {
    await writeFile(
      join(researchRoot, "00 Project Admin/10 Project Definition.json"),
      JSON.stringify({
        contract_version: 4,
        project: {
          key: "fixture",
          folder: "Fixture project",
          title: "Research",
          status: "active",
        },
        profile: "ureca",
        evidence: { identity: "owner-supplied", confirmation: "confirmed" },
      }),
    );
  }
  await writeFile(authorityPath, JSON.stringify(originalRegister));
  const config = { stateRoot, driveMount };
  await writeFile(
    configPath,
    JSON.stringify({
      ...config,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Semester", status: "active", modules: ["MH2100"] },
      },
      research: {
        root: "Research",
        projects: {
          fixture: {
            folder: "Fixture project",
            status: "active",
            profile: "ureca",
            taskListTitle: "Fixture project",
          },
        },
      },
      tasks: {
        credentials: {
          scheduledRead: join(root, "read.json"),
          interactiveWrite: join(root, "write.json"),
        },
      },
    }),
  );
  await writeFile(
    providerPath,
    JSON.stringify({
      lists: [{ id: listId, title: target.title }],
      tasks: {
        [listId]: [parent, second],
      },
      taskPageSizes: { [listId]: 1 },
      ...(options.unreadable && { taskReadFailures: [listId] }),
    }),
  );
  const history = configuredTaskRecoveryStore(config);
  const receipt = createFileTaskRefreshReceiptStore({ ...config, target });
  const recoveryDirectory = join(stateRoot, "task-recovery");
  const readAuthority = () => readFile(authorityPath, "utf8");
  const readRegister = () =>
    (kind === "module"
      ? createModuleTaskRegisterStore({
          moduleRoot,
          module: target.title,
          semester: "Y1S1",
          stateRoot,
        })
      : createResearchTaskRegisterStore({
          resolveRoot: async () => researchRoot,
          stateRoot,
          project: {
            key: target.key,
            folder: "Fixture project",
            root: "Research",
            status: "active",
            profile: "ureca",
          },
        })
    ).read();
  const listHistory = () => history.list(target);
  async function call(
    operation:
      | "read_register"
      | "create"
      | "change"
      | "complete"
      | "finish"
      | "apply_plan",
    fault?:
      | "capture-rename"
      | "observe-send"
      | "delay-capture"
      | "provider-drift"
      | "duplicate-task"
      | "wrong-readback-id"
      | "lost-create-id"
      | "interrupt-verified-journal"
      | "interrupt-uncertain-journal"
      | "interrupt-create-readback"
      | "competing-finish",
    arguments_: Record<string, string | undefined> = {},
    overlapping?: object,
  ) {
    const request = {
      jsonrpc: "2.0",
      id: "fixture",
      method: "tools/call",
      params: {
        name:
          operation === "finish"
            ? "academic_finish"
            : operation === "apply_plan"
              ? "tasks_apply_plan"
              : `${kind === "module" ? "" : "research_"}tasks_${operation}`,
        arguments:
          operation === "finish" || operation === "apply_plan"
            ? arguments_
            : {
                ...(kind === "module"
                  ? { semester: "Y1S1", module: target.title }
                  : { research_project: target.key }),
                ...(operation === "change" || operation === "complete"
                  ? { task_id: taskId }
                  : {}),
                ...(operation === "create"
                  ? {
                      source_occurrence_id: "fixture-source/occurrence-1",
                      ...(arguments_.source_occurrence_id?.startsWith(
                        "finish-clock:",
                      )
                        ? {}
                        : { do_date: "2026-08-27" }),
                      title: "Practice fixture",
                      notes: "Explicit fixture notes.",
                      source: "Fixture source",
                    }
                  : {}),
                ...(operation === "change" ? { title: changedTitle } : {}),
                ...arguments_,
              },
      },
    };
    const { stdout, stderr } = await execute(
      process.execPath,
      [
        "--import",
        new URL("../support/fake-tasks-preload.js", import.meta.url).href,
        "--input-type=module",
        "--eval",
        `
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { GoogleUserRequester } from ${JSON.stringify(new URL("../../src/google-user-requester.js", import.meta.url).href)};
import { createConfiguredOperationsTools, OPERATIONS_SERVER_INFO } from ${JSON.stringify(new URL("../../src/operations/run-operations-server.js", import.meta.url).href)};
import { createMcpDispatcher } from ${JSON.stringify(new URL("../../src/operations/dispatch-mcp-message.js", import.meta.url).href)};
import { configuredTaskRecoveryStore } from ${JSON.stringify(new URL("../../src/tasks/configured-task-recovery.js", import.meta.url).href)};
const fault = process.argv[3];
let dispatch;
let captured = false;
if (fault === "capture-rename" || fault === "delay-capture" || fault === "provider-drift" || fault === "duplicate-task" || fault === "competing-finish") {
  const rename = fs.rename;
  fs.rename = async (from, to) => {
    if (!from.startsWith(${JSON.stringify(`${recoveryDirectory}/.capture-`)}))
      return rename(from, to);
    if (fault === "capture-rename")
      throw new Error("Fixture lost recovery publication");
    if (fault === "delay-capture") {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await rename(from, to);
      captured = true;
      return;
    }
    await rename(from, to);
    if (fault === "competing-finish") {
      const overlapping = JSON.parse(process.env.FIXTURE_OVERLAPPING_FINISH);
      const result = await dispatch({
        jsonrpc: "2.0", id: "competing", method: "tools/call",
        params: { name: "academic_finish", arguments: { request_json: JSON.stringify(overlapping) } },
      });
      process.stderr.write("fixture-competing-finish:" + JSON.parse(result.result.content[0].text).issue?.code + "\\n");
      return;
    }
    const statePath = ${JSON.stringify(providerPath)};
    const state = JSON.parse(await fs.readFile(statePath, "utf8"));
    const tasks = state.tasks[${JSON.stringify(listId)}];
    const task = tasks.find(({ id }) => id === ${JSON.stringify(taskId)});
    if (fault === "duplicate-task") tasks.push(task);
    else tasks.find(({ id }) => id === "second-task").assignmentInfo.driveResourceInfo.driveFileId = "changed-assignment-source";
    await fs.writeFile(statePath, JSON.stringify(state));
  };
  syncBuiltinESMExports();
}
if (fault === "interrupt-verified-journal" || fault === "interrupt-uncertain-journal") {
  const phase = fault === "interrupt-verified-journal" ? "verified" : "uncertain";
  const rename = fs.rename;
  fs.rename = async (from, to) => {
    if (from.startsWith(${JSON.stringify(`${stateRoot}/task-operations/.`)}) && from.endsWith(".tmp")) {
      const record = JSON.parse(await fs.readFile(from, "utf8"));
      if (record.phase === phase) {
        process.stderr.write("fixture-interrupted-task-journal:" + phase + "\\n");
        throw new Error("Fixture interrupted Task journal publication");
      }
    }
    return rename(from, to);
  };
  syncBuiltinESMExports();
}
const exactUrl = ${JSON.stringify(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks/${taskId}`)};
const request = GoogleUserRequester.prototype.request;
GoogleUserRequester.prototype.request = async function (options) {
  if ((fault === "observe-send" || fault === "delay-capture") && options.method === "PATCH") {
    if (fault === "delay-capture" && !captured) {
      process.stderr.write("provider send preceded delayed preimage publication");
      throw new Error("provider send preceded delayed preimage publication");
    }
    assert.equal(options.url, exactUrl);
    assert.deepEqual(options.data, ${JSON.stringify(
      operation === "complete"
        ? { status: "completed" }
        : { title: changedTitle },
    )});
    const history = configuredTaskRecoveryStore(${JSON.stringify(config)});
    const versions = await history.list(${JSON.stringify(target)});
    const before = versions.filter((version) => version.reason === "before-operation");
    assert.equal(before.length, 1, "preimage must be durably readable before provider send");
    const snapshot = await history.read(before[0].snapshotId);
    assert.equal(snapshot.operation?.phase, "before-send");
    assert.match(snapshot.operation?.planDigest ?? "", /^[0-9a-f]{64}$/u);
    assert.equal(snapshot.operation?.taskId, ${JSON.stringify(taskId)});
    assert.deepEqual(snapshot.live, ${JSON.stringify([original, second])});
    assert.equal(snapshot.register.tasks[0].title, ${JSON.stringify(original.title)});
    process.stderr.write("fixture-observed-exact-preimage");
  }
  const response = await request.call(this, options);
  if (fault === "wrong-readback-id" && options.method === "PATCH" && options.data?.status === "completed") {
    const state = JSON.parse(await fs.readFile(${JSON.stringify(providerPath)}, "utf8"));
    state.tasks[${JSON.stringify(listId)}].find(({ id }) => id === ${JSON.stringify(taskId)}).completed = ${JSON.stringify(completionTime)};
    await fs.writeFile(${JSON.stringify(providerPath)}, JSON.stringify(state));
  }
  if (fault === "wrong-readback-id" && options.method === "GET" && options.url === exactUrl)
    return { data: { ...response.data, id: "wrong-id" } };
  if (fault === "interrupt-create-readback" && options.method === "GET" && options.url?.endsWith("/created-1"))
    throw new Error("Fixture lost exact create readback");
  if (fault === "lost-create-id" && options.method === "POST")
    return { data: {} };
  return response;
};
const tools = await createConfiguredOperationsTools(process.argv[1]);
dispatch = createMcpDispatcher({ tools, serverInfo: OPERATIONS_SERVER_INFO });
process.stdout.write(JSON.stringify(await dispatch(JSON.parse(process.argv[2]))));`,
        configPath,
        JSON.stringify(request),
        fault ?? "ordinary",
      ],
      {
        env: {
          ...process.env,
          NODE_OPTIONS: "",
          ACADEMIC_OS_FAKE_TASKS_STATE: providerPath,
          ...(overlapping !== undefined && {
            FIXTURE_OVERLAPPING_FINISH: JSON.stringify(overlapping),
          }),
        },
        timeout: 30_000,
      },
    );
    const markers = stderr.match(/fixture-observed-exact-preimage/gu) ?? [];
    assert.equal(
      markers.length,
      fault === "observe-send" || fault === "delay-capture" ? 1 : 0,
      stderr,
    );
    const journalFault = /^interrupt-(verified|uncertain)-journal$/u.exec(
      fault ?? "",
    );
    if (journalFault)
      assert.match(
        stderr,
        new RegExp(`fixture-interrupted-task-journal:${journalFault[1]}`, "u"),
      );
    const response = JSON.parse(stdout);
    assert.equal(response.error, undefined, stdout);
    return {
      competingFinish: /fixture-competing-finish:([^\n]+)/u.exec(stderr)?.[1],
      failed: response.result.isError,
      report: JSON.parse(response.result.content[0].text),
    };
  }
  const readProvider = () => readFile(providerPath, "utf8");
  const providerWrites = async () => {
    const { requests } = JSON.parse(await readProvider()) as {
      requests?: { method: string }[];
    };
    return (requests ?? []).filter(({ method }) => method !== "GET");
  };
  const simulateNativeDay = async (id: string, day: string) => {
    const state = JSON.parse(await readFile(providerPath, "utf8"));
    const task = state.tasks[listId].find(
      (task: { id: string }) => task.id === id,
    );
    assert(task);
    task.due = `${day}T00:00:00.000Z`;
    await writeFile(providerPath, JSON.stringify(state));
    await call("read_register");
  };
  return {
    simulateNativeDay,
    stateRoot,
    target,
    history,
    listHistory,
    receipt,
    readAuthority,
    readRegister,
    recoveryDirectory,
    call,
    readProvider,
    providerWrites,
  };
}

describe("configured direct Task recovery", { concurrency: 3 }, () => {
  test("configured direct Task writes retain the preimage before sending", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind);
        const result = await f.call("change", "observe-send");
        assert.equal(result.report.outcome, "applied", JSON.stringify(result));
        assert.equal(result.failed, false);
        assert.equal((await f.providerWrites()).length, 1);
        assert.equal(result.report.register.freshness, "fresh");
        const receipt = await f.receipt.read();
        assert.deepEqual(receipt, result.report.register.receipt);
        assert.ok(receipt?.configBinding);
        const register = await f.readRegister();
        assert.ok(register);
        assert.equal(
          register.tasks.find((task) => task.taskId === taskId)?.title,
          changedTitle,
        );
        assert.equal(
          JSON.parse(await f.readAuthority()).tasks[0].title,
          changedTitle,
        );
        assert.equal(receipt.generation, taskRegisterGeneration(register));
        const versions = await f.listHistory();
        const after = versions.find(({ reason }) => reason === "refresh");
        assert.ok(after);
        assert.equal(
          (await f.history.read(after.snapshotId)).live.find(
            ({ id }) => id === taskId,
          )?.title,
          changedTitle,
        );
      });
    }
  });

  test("configured direct Task writes wait for delayed preimage publication", async (t) => {
    const f = await fixture(t, "module");
    const result = await f.call("change", "delay-capture");
    assert.equal(result.report.outcome, "applied", JSON.stringify(result));
    assert.equal((await f.providerWrites()).length, 1);
    assert.equal((await f.readRegister())?.tasks[0]?.title, changedTitle);
  });

  test("configured direct completion patches the exact task and publishes it fresh", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind);
        const result = await f.call("complete", "observe-send");
        assert.equal(result.failed, true, JSON.stringify(result));
        assert.equal(result.report.outcome, "pending");
        assert.equal(result.report.code, "native-clock-pending");
        assert.equal(result.report.register.freshness, "fresh");
        const register = await f.readRegister();
        assert.equal(
          register?.tasks.find((task) => task.taskId === taskId)?.status,
          "completed",
        );
        assert.equal((await f.providerWrites()).length, 1);
      });
    }
  });

  test("configured direct Task writes fail closed when preimage capture fails", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind);
        await f.history.capture({
          target: f.target,
          listId: "fixture-list",
          register: { listId: "fixture-list", tasks: [] },
          live: [{ ...original, status: "needsAction" }],
          reason: "refresh",
        });
        const originalHistory = await f.listHistory();
        const originalAuthority = await f.readAuthority();
        const result = await f.call("change", "capture-rename");
        assert.equal(
          (await f.providerWrites()).length,
          0,
          "capture failure must send no provider write",
        );
        assert.equal(result.report.outcome, "conflict", JSON.stringify(result));
        assert.equal(result.failed, true);
        assert.equal(result.report.code, "recovery-unavailable");
        assert.equal(await f.readAuthority(), originalAuthority);
        assert.deepEqual(await f.listHistory(), originalHistory);
        assert.equal(await f.receipt.read(), undefined);
        await chmod(f.recoveryDirectory, 0o755);
        const unsafe = await f.call("change");
        assert.equal(
          (await f.providerWrites()).length,
          0,
          "unsafe recovery must send no provider write",
        );
        assert.equal(unsafe.report.outcome, "conflict", JSON.stringify(unsafe));
      });
    }
  });

  test("configured direct Task writes refuse provider drift during capture", async (t) => {
    for (const [fault, code] of [
      ["provider-drift", "stale-snapshot"],
      ["duplicate-task", "preflight-unavailable"],
    ] as const) {
      await t.test(fault, async (child) => {
        const f = await fixture(child, "module");
        const authority = await f.readAuthority();
        const result = await f.call("change", fault);
        assert.equal((await f.providerWrites()).length, 0);
        assert.equal(result.report.outcome, "conflict", JSON.stringify(result));
        assert.equal(result.report.code, code);
        const [before] = await f.listHistory();
        assert.ok(before);
        assert.equal(before.reason, "before-operation");
        const snapshot = await f.history.read(before.snapshotId);
        assert.deepEqual(
          snapshot.live.find(({ id }) => id === second.id)?.assignmentInfo,
          second.assignmentInfo,
        );
        assert.equal(await f.readAuthority(), authority);
      });
    }
  });

  test("configured exact register reads retain all pages, recovery and freshness", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind, { stale: true });
        const before = await f.readAuthority();
        const result = await f.call("read_register", undefined, {
          task_id: second.id,
        });
        assert.equal(result.failed, false, JSON.stringify(result));
        assert.equal(result.report.outcome, "read");
        assert.equal(result.report.register.freshness, "fresh");
        assert.equal(result.report.register.counts.tasks, 2);
        assert.deepEqual(
          result.report.tasks.map(({ taskId }: { taskId: string }) => taskId),
          [second.id],
        );
        const [summary] = await f.listHistory();
        assert.ok(
          summary,
          "successful read must retain private provider history",
        );
        assert.equal(summary.reason, "refresh");
        const snapshot = await f.history.read(summary.snapshotId);
        assert.equal(snapshot.register.tasks[0]?.title, "Older register title");
        assert.deepEqual(snapshot.live, [original, second]);
        assert.deepEqual(
          await f.receipt.read(),
          result.report.register.receipt,
        );
        assert.ok(result.report.register.receipt.configBinding);
        const refreshed = await f.readAuthority();
        assert.notEqual(refreshed, before);
        assert.equal((await f.readRegister())?.tasks[0]?.title, original.title);

        const missing = await f.call("read_register", undefined, {
          task_id: second.id.toUpperCase(),
        });
        assert.equal(missing.failed, false);
        assert.equal(missing.report.outcome, "read");
        assert.equal(missing.report.register.counts.tasks, 2);
        assert.deepEqual(missing.report.tasks, []);
        const full = await f.call("read_register");
        assert.deepEqual(full.report.tasks, (await f.readRegister())?.tasks);
        assert.equal(await f.readAuthority(), refreshed);
        assert.equal((await f.providerWrites()).length, 0);
      });
    }
  });

  test("an unavailable provider leaves exact register absence stale", async (t) => {
    const f = await fixture(t, "module", { unreadable: true });
    const before = await f.readAuthority();
    const result = await f.call("read_register", undefined, {
      task_id: second.id,
    });
    assert.equal(result.failed, true);
    assert.equal(result.report.outcome, "stale");
    assert.equal(result.report.register.counts.tasks, 1);
    assert.equal(result.report.register.freshness, "stale");
    assert.ok(result.report.register.failure);
    assert.deepEqual(result.report.tasks, []);
    assert.equal(await f.readAuthority(), before);
    assert.deepEqual(await f.listHistory(), []);
    assert.deepEqual(await f.receipt.read(), result.report.register.receipt);
    assert.deepEqual(await f.providerWrites(), []);
  });

  test("configured direct completion rejects wrong readback identity then reconciles without another PATCH", async (t) => {
    const f = await fixture(t, "module");
    const first = await f.call("complete", "wrong-readback-id");
    assert.equal(first.failed, true);
    assert.equal(first.report.outcome, "uncertain");
    assert.equal(first.report.code, "readback-conflict");
    assert.equal(first.report.taskId, taskId);
    assert.equal((await f.readRegister())?.tasks[0]?.status, "open");
    const replay = await f.call("complete");
    assert.equal(replay.failed, true);
    assert.equal(replay.report.code, "native-clock-pending");
    assert.equal(replay.report.registerFresh, true);
    assert.equal(replay.report.operationId, first.report.operationId);
    assert.equal((await f.readRegister())?.tasks[0]?.status, "completed");
    assert.equal((await f.providerWrites()).length, 1);
  });

  test("fresh Finish discovery recovers interrupted direct completion with exact split timing", async (t) => {
    const f = await fixture(t, "module");
    const actual = {
      kind: "measured",
      intervals: [firstSpell, secondSpell].map((interval, index) => ({
        ...interval,
        evidence: { source: "timer", ref: `fixture-spell-${index}` },
      })),
    };
    const interrupted = await f.call("complete", "wrong-readback-id", {
      timing_json: JSON.stringify({ actual }),
    });
    assert.equal(
      interrupted.report.code,
      "readback-conflict",
      JSON.stringify(interrupted),
    );
    assert.equal((await f.providerWrites()).length, 1);
    const { report: discovered } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.equal(
      discovered.pending.length,
      0,
      "interruption preceded the first Finish receipt",
    );
    const [operation] = discovered.pendingTaskOperations ?? [];
    assert.ok(
      operation,
      "fresh Finish discovery must report the interrupted operation",
    );
    assert.equal(operation.operationId, interrupted.report.operationId);
    assert.equal(operation.taskId, taskId);
    const resume = () =>
      finishRequest(f, {
        action: "resume",
        target: finishTarget,
        sessionId: operation.sessionId,
        activityId: operation.activityId,
      });
    const { report: recovered } = await resume();
    assert.equal(
      recovered.issue?.code,
      "native-clock-pending",
      JSON.stringify(recovered),
    );
    assert.equal(recovered.task.completedAt, completionTime);
    assert.equal(recovered.receipt.actualKind, "measured");
    assert.deepEqual(
      recovered.clock.slots.map(
        ({ interval }: { interval: object }) => interval,
      ),
      [firstSpell, secondSpell],
    );
    const { report: replayed } = await resume();
    assert.equal(replayed.receipt.digest, recovered.receipt.digest);
    assert.equal((await f.providerWrites()).length, 1);
    const { report: after } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.equal(after.pendingTaskOperations?.length ?? 0, 0);
    assert.equal(after.pending[0].digest, recovered.receipt.digest);
  });

  test("fresh Finish recovers prepared readback-only Task timing", async (t) => {
    const date = "2026-08-27";
    const actual = {
      kind: "measured",
      intervals: [firstSpell, secondSpell].map((interval) => ({
        ...interval,
        evidence: { source: "timer", ref: "fixture-work" },
      })),
    };
    for (const operation of ["complete", "change"] as const) {
      await t.test(operation, async (child) => {
        const f = await fixture(child, "module", {
          completed: operation === "complete",
        });
        const initial =
          operation === "complete"
            ? await f.call(operation, "wrong-readback-id", {
                timing_json: JSON.stringify({ actual }),
              })
            : await f.call(operation, "interrupt-verified-journal", {
                title: undefined,
                do_date: date,
                timing_json: JSON.stringify({
                  plan: {
                    kind: "minutes",
                    date,
                    minutes: 32,
                    basis: "override",
                  },
                }),
              });
        assert.equal(
          initial.report.code,
          operation === "complete"
            ? "readback-conflict"
            : "owner-release-failed",
        );
        assert.equal(
          (
            await readTaskOperationRecord(
              f.stateRoot,
              initial.report.operationId,
            )
          )?.phase,
          "prepared",
        );
        const inspect = () =>
          finishRequest(f, { action: "inspect", target: finishTarget });
        const { report: discovered } = await inspect();
        assert.equal(discovered.pending.length, 0);
        const [handle] = discovered.pendingTaskOperations ?? [];
        assert.equal(handle?.operationId, initial.report.operationId);
        assert.equal(handle.taskId, taskId);
        const resume = () =>
          finishRequest(f, {
            action: "resume",
            target: finishTarget,
            sessionId: handle.sessionId,
            activityId: handle.activityId,
          });
        const { report: recovered } = await resume();
        assert.equal(
          recovered.issue?.code,
          "native-clock-pending",
          JSON.stringify(recovered),
        );
        assert.equal(recovered.task.taskId, taskId);
        if (operation === "complete") {
          assert.equal(recovered.task.completedAt, completionTime);
          assert.equal(recovered.receipt.actualKind, "measured");
          assert.deepEqual(
            recovered.clock.slots.map(
              ({ interval }: { interval: object }) => interval,
            ),
            [firstSpell, secondSpell],
          );
        } else {
          assert.equal(recovered.receipt.plan.minutes, 32);
          assert.equal(recovered.receipt.plan.date, date);
          assert.equal((await f.readRegister())?.tasks[0]?.doDate, undefined);
        }
        assert.equal(
          (await resume()).report.receipt.digest,
          recovered.receipt.digest,
        );
        const { report: after } = await inspect();
        assert.deepEqual(after.pendingTaskOperations, []);
        assert.equal(after.pending[0].digest, recovered.receipt.digest);
        assert.deepEqual(await f.providerWrites(), []);
      });
    }
  });

  test("fresh Finish recovers exact-plan timing when the provider change is a no-op", async (t) => {
    const f = await fixture(t, "module");
    const { report: snapshot } = await f.call("read_register");
    const date = "2026-08-27";
    const initial = await f.call("apply_plan", "interrupt-verified-journal", {
      plan_json: JSON.stringify({
        schemaVersion: 1,
        operationId: "exact-noop-with-timing",
        target: f.target,
        listId: "fixture-list",
        expectedSnapshot: snapshot.register.providerSnapshot,
        operation: { name: "change", taskId, title: original.title },
        policyVersion: "fixture-policy",
      }),
      timing_json: JSON.stringify({
        plan: { kind: "minutes", date, minutes: 32, basis: "override" },
      }),
    });
    assert.equal(initial.report.code, "owner-release-failed");
    const record = await readTaskOperationRecord(
      f.stateRoot,
      initial.report.operationId,
    );
    assert.equal(record?.phase, "prepared");
    assert.equal(record.effect?.localOnly, true);
    assert.equal(record.effect?.nativeDate, undefined);
    const inspect = () =>
      finishRequest(f, { action: "inspect", target: finishTarget });
    const { report: discovered } = await inspect();
    const [handle] = discovered.pendingTaskOperations;
    assert.equal(handle?.operationId, initial.report.operationId);
    const resume = () =>
      finishRequest(f, {
        action: "resume",
        target: finishTarget,
        sessionId: handle.sessionId,
        activityId: handle.activityId,
      });

    const fixtureRoot = dirname(f.stateRoot);
    const definition = join(
      fixtureRoot,
      "Drive/Semester/MH2100/00 Module Admin/10 Module Definition.json",
    );
    const originalDefinition = await readFile(definition, "utf8");
    await writeFile(definition, `${originalDefinition}\n`);
    assert.equal((await resume()).report.issue?.code, "definition-changed");
    await writeFile(definition, originalDefinition);

    const provider = join(fixtureRoot, "provider.json");
    const providerState = JSON.parse(await readFile(provider, "utf8"));
    const manualDate = "2026-08-28T00:00:00.000Z";
    const task = providerState.tasks["fixture-list"].find(
      ({ id }: { id: string }) => id === taskId,
    );
    task.due = manualDate;
    await writeFile(provider, JSON.stringify(providerState));
    assert.equal((await resume()).report.issue?.code, "readback-conflict");
    const drifted = JSON.parse(await readFile(provider, "utf8"));
    const driftedTask = drifted.tasks["fixture-list"].find(
      ({ id }: { id: string }) => id === taskId,
    );
    assert.equal(driftedTask.due, manualDate);
    assert.deepEqual(await f.providerWrites(), []);
    delete driftedTask.due;
    await writeFile(provider, JSON.stringify(drifted));

    const { report: recovered } = await resume();
    assert.equal(recovered.issue?.code, "native-clock-pending");
    assert.equal(recovered.receipt.plan.date, date);
    assert.equal(recovered.receipt.plan.minutes, 32);
    assert.equal(
      (await resume()).report.receipt.digest,
      recovered.receipt.digest,
    );
    assert.deepEqual((await inspect()).report.pendingTaskOperations, []);
    assert.deepEqual(await f.providerWrites(), []);
  });

  test("fresh Finish refuses prepared Task timing that requires a first send", async (t) => {
    const f = await fixture(t, "module");
    const date = "2026-08-27";
    const initial = await f.call("change", "interrupt-uncertain-journal", {
      do_date: date,
      timing_json: JSON.stringify({
        plan: { kind: "minutes", date, minutes: 32, basis: "override" },
      }),
    });
    assert.equal(initial.report.code, "owner-release-failed");
    const record = await readTaskOperationRecord(
      f.stateRoot,
      initial.report.operationId,
    );
    assert.equal(record?.phase, "prepared");
    assert.equal(record.effect?.nativeDate, true);
    assert.equal(record.effect?.localOnly, undefined);
    const { report: inspect } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.deepEqual(inspect.pendingTaskOperations, []);
    const { report: resumed } = await finishRequest(f, {
      action: "resume",
      target: finishTarget,
      sessionId: taskTimingSession(finishTarget, record.plan.operationId),
      activityId: taskTimingActivity,
    });
    assert.equal(resumed.issue?.code, "task-operation-unconfirmed");
    assert.equal(resumed.receipt, undefined);
    assert.deepEqual(await f.providerWrites(), []);
  });

  test("Finish discovery reconciles lost direct creates only with exact owner evidence", async (t) => {
    const f = await fixture(t, "module");
    const initial = await f.call("create", "lost-create-id", {
      timing_json: JSON.stringify({
        plan: {
          kind: "minutes",
          date: "2026-08-27",
          minutes: 32,
          basis: "override",
        },
      }),
    });
    assert.equal(initial.report.code, "provider-outcome-unknown");
    const { report: inspected } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    const [operation] = inspected.pendingTaskOperations;
    assert.equal(operation.operationId, initial.report.operationId);
    assert.equal(operation.taskId, null);
    assert.equal(
      JSON.stringify(inspected.pendingTaskOperations).includes(
        "Explicit fixture notes.",
      ),
      false,
    );
    const resume = (reconcileCreate?: object) =>
      finishRequest(f, {
        action: "resume",
        target: finishTarget,
        sessionId: operation.sessionId,
        activityId: operation.activityId,
        ...(reconcileCreate && { reconcileCreate }),
      });
    assert.equal((await resume()).report.issue.code, "unknown-create-outcome");
    const evidence = {
      taskId: "created-1",
      ownerRef: "exact fixture editor readback",
    };
    assert.equal(
      (await resume({ ...evidence, digest: "0".repeat(64) })).report.issue.code,
      "create-reconciliation-mismatch",
    );
    assert.equal(
      (await resume({ ...evidence, taskId, digest: operation.planDigest }))
        .report.issue.code,
      "create-reconciliation-preimage-conflict",
    );
    const { report: recovered } = await resume({
      ...evidence,
      digest: operation.planDigest,
    });
    assert.equal(
      recovered.issue.code,
      "native-clock-pending",
      JSON.stringify(recovered),
    );
    assert.equal(recovered.task.taskId, evidence.taskId);
    assert.equal(recovered.receipt.plan.minutes, 32);
    assert.deepEqual(
      (await f.providerWrites()).map(({ method }) => method),
      ["POST"],
    );
  });

  test("configured direct change checks registration and refuses assigned Tasks", async (t) => {
    const f = await fixture(t, "module");
    const unregistered = await f.call("change", undefined, {
      task_id: second.id,
    });
    assert.equal(unregistered.report.code, "unregistered-task");
    assert.equal((await f.providerWrites()).length, 0);
    await f.call("read_register");
    const assigned = await f.call("change", undefined, { task_id: second.id });
    assert.equal(assigned.report.code, "assigned-task");
    assert.equal((await f.providerWrites()).length, 0);
  });

  test("configured timing-only Task changes retain the planned interval for native editing", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind);
        const plan = {
          kind: "minutes",
          date: "2026-08-27",
          minutes: 45,
          basis: "override",
        };
        const { report } = await f.call("change", undefined, {
          title: undefined,
          timing_json: JSON.stringify({ plan }),
        });
        assert.equal(
          report.code,
          "native-clock-pending",
          JSON.stringify(report),
        );
        assert.deepEqual(report.timing.receipt.plan, plan);
        assert.equal(report.taskId, taskId);
        assert.deepEqual(await f.providerWrites(), []);
      });
    }
  });

  test("configured Task reschedule preserves provider date until the exact native clock is witnessed", async (t) => {
    const f = await fixture(t, "module");
    const timing_json = JSON.stringify({
      kind: "tutorial",
      plan: {
        kind: "minutes",
        date: "2026-08-27",
        minutes: 45,
        basis: "override",
      },
    });
    const request = { do_date: "2026-08-27", timing_json };
    const first = await f.call("change", "observe-send", request);
    assert.equal(first.report.code, "native-clock-pending");
    assert.equal(first.report.timing.clock.state, "pending");
    assert.equal(first.report.timing.receipt.plan.minutes, 45);
    assert.equal((await f.readRegister())?.tasks[0]?.doDate, undefined);
    const replay = await f.call("change", undefined, request);
    assert.equal(replay.report.code, "native-clock-pending");
    assert.equal(
      replay.report.timing.receipt.digest,
      first.report.timing.receipt.digest,
    );
    assert.equal((await f.providerWrites()).length, 1);
  });

  test("already-completed Task accepts exact split effort after an unknown receipt without another status write", async (t) => {
    const f = await fixture(t, "module");
    const first = await f.call("complete");
    assert.equal(first.report.timing.receipt.actualKind, "unknown");
    const timing_json = JSON.stringify({
      actual: {
        kind: "measured",
        intervals: [
          {
            start: "2026-08-27T09:00+08:00",
            end: "2026-08-27T09:25+08:00",
            timezone: "Asia/Singapore",
            evidence: { source: "timer", ref: "fixture-1" },
          },
          {
            start: "2026-08-27T10:00+08:00",
            end: "2026-08-27T10:20+08:00",
            timezone: "Asia/Singapore",
            evidence: { source: "timer", ref: "fixture-2" },
          },
        ],
      },
    });
    const fixed = await f.call("complete", undefined, { timing_json });
    assert.equal(
      fixed.report.code,
      "native-clock-pending",
      JSON.stringify(fixed),
    );
    assert.equal(fixed.report.timing.receipt.actualKind, "measured");
    assert.equal(
      fixed.report.timing.receipt.sessionId,
      first.report.timing.receipt.sessionId,
    );
    assert.equal(fixed.report.timing.receipt.revision, 2);
    assert.equal(fixed.report.timing.clock.slots.length, 2);
    assert.equal(fixed.report.completedAt, first.report.completedAt);
    const replay = await f.call("complete", undefined, { timing_json });
    assert.equal(
      replay.report.timing.receipt.digest,
      fixed.report.timing.receipt.digest,
    );
    assert.equal((await f.providerWrites()).length, 1);
  });

  function finishRequest(
    f: Awaited<ReturnType<typeof fixture>>,
    input: object,
  ) {
    return f.call("finish", undefined, { request_json: JSON.stringify(input) });
  }

  const finishTarget = { semester: "Y1S1", module: "MH2100" };
  const firstSpell = {
    start: "2026-08-27T09:00+08:00",
    end: "2026-08-27T09:25+08:00",
    timezone: "Asia/Singapore",
  };
  const secondSpell = {
    ...firstSpell,
    start: "2026-08-27T10:00+08:00",
    end: "2026-08-27T10:20+08:00",
  };

  async function splitFinish(f: Awaited<ReturnType<typeof fixture>>) {
    const { report: inspection } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    const intent = {
      action: "commit",
      target: finishTarget,
      definitionSha256: inspection.definitionSha256,
      sessionId: "split-work",
      activityId: "activity",
      evidenceRef: "fixture-actual",
      title: original.title,
      kind: "tutorial",
      date: "2026-08-27",
      task: { name: "track", taskId, listId: "fixture-list" },
      actual: {
        kind: "measured",
        intervals: [firstSpell, secondSpell].map((interval, index) => ({
          ...interval,
          evidence: { source: "timer", ref: `fixture-spell-${index}` },
        })),
      },
    };
    const { report } = await finishRequest(f, intent);
    assert.equal(report.effort?.measuredMinutes, 45, JSON.stringify(report));
    assert.equal(report.clock.slots.length, 2);
    return {
      intent,
      occurrence: report.clock.slots[1].occurrenceId as string,
      request: (id: string, slot: number, interval: object) => ({
        action: "clock",
        target: finishTarget,
        sessionId: intent.sessionId,
        activityId: intent.activityId,
        digest: report.receipt.digest,
        slot,
        taskId: id,
        source: "computer-use",
        nonrecurring: true,
        interval,
      }),
      resume: () =>
        finishRequest(f, {
          action: "resume",
          target: finishTarget,
          sessionId: intent.sessionId,
          activityId: intent.activityId,
        }),
      otherIntent: {
        ...intent,
        sessionId: "competing-work",
        evidenceRef: "fixture-other",
        actual: { kind: "measured", intervals: [intent.actual.intervals[1]] },
      },
    };
  }

  test("configured split continuation completion uses the parent effort only", async (t) => {
    const f = await fixture(t, "module", { completed: true });
    const parent = await splitFinish(f);
    const create = {
      title: "Second spell",
      source_occurrence_id: parent.occurrence,
    };
    const uncertain = await f.call(
      "create",
      "interrupt-create-readback",
      create,
    );
    assert.equal(
      uncertain.report.outcome,
      "uncertain",
      JSON.stringify(uncertain),
    );
    assert.equal(uncertain.report.taskId, "created-1");
    const retry = await f.call("create", undefined, create);
    assert.equal(retry.report.code, "native-clock-continuation-pending");
    assert.equal(retry.report.taskId, uncertain.report.taskId);
    assert.equal(retry.report.operationId, uncertain.report.operationId);
    const continuation = retry.report.taskId;
    const coordinates = parent.request(continuation, 1, secondSpell);
    const prepare = (parts = coordinates) =>
      finishRequest(f, {
        ...parts,
        stage: "prepare",
        before: null,
        observedAt: new Date().toISOString(),
      });
    assert.equal(
      (await prepare(parent.request(taskId, 1, secondSpell))).report.issue
        ?.code,
      "native-clock-mismatch",
    );
    assert.equal(
      (await prepare()).report.issue?.code,
      "native-clock-continuation-open",
    );
    const timing_json = JSON.stringify({ actual: parent.intent.actual });
    const doubleCredit = await f.call("complete", undefined, {
      task_id: continuation,
      timing_json,
    });
    assert.equal(
      doubleCredit.report.code,
      "native-clock-continuation-timing-owned-by-parent",
    );
    assert.equal((await f.providerWrites()).length, 1);
    const complete = await f.call("complete", undefined, {
      task_id: continuation,
    });
    assert.equal(complete.report.outcome, "applied", JSON.stringify(complete));
    assert.equal(complete.report.timing, undefined);
    const { report: pendingAfterCompletion } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.deepEqual(pendingAfterCompletion.pendingTaskOperations, []);
    assert.equal(
      pendingAfterCompletion.pending[0].sessionId,
      parent.intent.sessionId,
    );
    const completedAgain = await f.call("complete", undefined, {
      task_id: continuation,
    });
    assert.equal(
      completedAgain.report.outcome,
      "applied",
      JSON.stringify(completedAgain),
    );
    assert.equal((await f.providerWrites()).length, 2);
    for (const [id, slot, spell] of [
      [taskId, 0, firstSpell],
      [continuation, 1, secondSpell],
    ] as const) {
      const coords = parent.request(id, slot, spell);
      const { report } = await prepare(coords);
      const binding = report.clock.slots[slot].binding;
      assert(binding, JSON.stringify(report));
      await f.simulateNativeDay(id, "2026-08-27");
      const { report: witness } = await finishRequest(f, {
        ...coords,
        stage: "witness",
        binding,
        observedAt: new Date().toISOString(),
      });
      assert.equal(
        witness.clock.slots[slot].current,
        true,
        JSON.stringify(witness),
      );
    }
    const { report: resume } = await parent.resume();
    assert.equal(resume.clock.state, "witnessed");
    assert.equal(resume.task.completedAt, completionTime);
    assert.equal(resume.effort.measuredMinutes, 45);
    const { report: inspection } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.equal(inspection.page.recentCount, 1);
    assert.equal(inspection.effort.unknownCount, 0);
    assert.deepEqual(
      (await f.providerWrites()).map(({ method }) => method),
      ["POST", "PATCH"],
    );

    const { report: competing } = await finishRequest(f, parent.otherIntent);
    assert.equal(
      competing.issue?.code,
      "native-clock-ambiguous",
      JSON.stringify(competing),
    );
    const { report: conflicted } = await parent.resume();
    assert.equal(conflicted.issue.code, "native-clock-ambiguous");
    const { report: pending } = await finishRequest(f, {
      action: "inspect",
      target: finishTarget,
    });
    assert.equal(pending.page.pendingCount, 2);
    assert.equal(
      pending.pending.find(
        ({ sessionId }: { sessionId: string }) =>
          sessionId === parent.intent.sessionId,
      )?.clock.limitation,
      "ambiguous-intervals",
    );
  });

  test("configured open split continuation refuses invalid occurrence and serializes competing effort before send", async (t) => {
    const f = await fixture(t, "module");
    const parent = await splitFinish(f);
    const create = {
      title: "Open second spell",
      source_occurrence_id: parent.occurrence,
    };
    for (const occurrence of [
      "finish-clock:malformed",
      `finish-clock:${"0".repeat(64)}`,
    ]) {
      const result = await f.call("create", undefined, {
        ...create,
        source_occurrence_id: occurrence,
      });
      assert.equal(
        result.report.code,
        "native-clock-continuation-mismatch",
        JSON.stringify(result),
      );
    }
    const dated = await f.call("create", undefined, {
      ...create,
      do_date: "2026-08-27",
    });
    assert.equal(
      dated.report.code,
      "native-clock-continuation-timing-owned-by-parent",
    );
    assert.equal((await f.providerWrites()).length, 0);
    const lost = await f.call(
      "create",
      "competing-finish",
      create,
      parent.otherIntent,
    );
    assert.equal(lost.competingFinish, "finish-journal-unavailable");
    assert.equal(lost.report.code, "native-clock-continuation-pending");
    assert.equal(lost.report.taskId, "created-1");
    const id = lost.report.taskId;
    const slot = parent.request(id, 1, secondSpell);
    const { report } = await finishRequest(f, {
      ...slot,
      stage: "prepare",
      before: null,
      observedAt: new Date().toISOString(),
    });
    assert(report.clock?.slots[1].binding, JSON.stringify(report));
    await f.simulateNativeDay(id, "2026-08-27");
    const { report: witness } = await finishRequest(f, {
      ...slot,
      stage: "witness",
      binding: report.clock.slots[1].binding,
      observedAt: new Date().toISOString(),
    });
    assert.equal(witness.clock.slots[1].current, true);
    assert.equal(
      (await f.readRegister())?.tasks.find(({ taskId }) => taskId === id)
        ?.status,
      "open",
    );
    assert.deepEqual(
      (await f.providerWrites()).map(({ method }) => method),
      ["POST"],
    );
  });

  test("configured split continuation never retries a create with an unknown identity", async (t) => {
    const f = await fixture(t, "module");
    const parent = await splitFinish(f);
    const create = {
      title: "Second spell",
      source_occurrence_id: parent.occurrence,
    };
    const initial = await f.call("create", "lost-create-id", create);
    assert.equal(initial.report.code, "provider-outcome-unknown");
    const replay = await f.call("create", undefined, create);
    assert.equal(replay.report.code, "unknown-create-outcome");
    assert.equal(replay.report.operationId, initial.report.operationId);
    assert.equal(replay.report.taskId, null);
    await f.call("read_register");
    const bind = await finishRequest(f, {
      ...parent.request("created-1", 1, secondSpell),
      stage: "prepare",
      before: null,
      observedAt: new Date().toISOString(),
    });
    assert.equal(bind.report.issue?.code, "native-clock-continuation-mismatch");
    const overlap = await finishRequest(f, parent.otherIntent);
    assert.equal(overlap.report.issue?.code, "native-clock-ambiguous");
    const parked = await f.call("create", undefined, create);
    assert.equal(parked.report.code, "unknown-create-outcome");
    const verifiedCreate = {
      ...create,
      reconcile_create_json: JSON.stringify({
        taskId: "created-1",
        ownerRef: "exact owner readback",
      }),
    };
    const reconcile = await f.call("create", undefined, verifiedCreate);
    assert.equal(
      reconcile.report.code,
      "create-reconciliation-authority-changed",
    );
    const resolved = await finishRequest(f, {
      ...parent.otherIntent,
      supersedes: overlap.report.receipt.digest,
      actual: { kind: "unknown" },
    });
    assert.equal(resolved.report.clock.limitation, "missing-actual-interval");
    const confirmed = await f.call("create", undefined, verifiedCreate);
    assert.equal(confirmed.report.code, "native-clock-continuation-pending");
    assert.equal(confirmed.report.taskId, "created-1");
    assert.equal(confirmed.report.operationId, initial.report.operationId);
    assert.deepEqual(
      (await f.providerWrites()).map(({ method }) => method),
      ["POST"],
    );
  });

  test("Operations exact-plan transport refuses duplicate fields before Task observation", async (t) => {
    const f = await fixture(t, "module");
    const plan = JSON.stringify({
      schemaVersion: 1,
      operationId: "fixture-exact-create",
      target: f.target,
      listId: "fixture-list",
      expectedSnapshot: "0".repeat(64),
      operation: { name: "create", title: "Fixture" },
      sourceOccurrenceId: "fixture-exact-create",
      policyVersion: "fixture-policy",
    });
    const providerBefore = await f.readProvider();
    for (const [inputs, diagnostic] of [
      [
        {
          plan_json: plan.replace(
            '"operationId":',
            '"operationId":"other","operationId":',
          ),
        },
        "plan_json must be valid JSON.",
      ],
      [
        { plan_json: plan, timing_json: '{"workload":1,"workload":2}' },
        "Supply timing_json with valid Finish kind, workload, plan or actual fields.",
      ],
      [
        {
          plan_json: plan,
          reconcile_create_json:
            '{"taskId":"other","taskId":"created-1","ownerRef":"fixture"}',
        },
        "reconcile_create_json must contain the exact taskId and ownerRef.",
      ],
    ] as const) {
      const result = await f.call("apply_plan", undefined, inputs);
      assert.equal(
        result.report.failure?.code,
        "invalid-arguments",
        JSON.stringify(result.report),
      );
      assert.equal(result.report.failure.message, diagnostic);
    }
    assert.equal(await f.readProvider(), providerBefore);
    assert.deepEqual(await f.listHistory(), []);
  });

  test("exact-plan timing refuses changes to a split continuation before any provider PATCH", async (t) => {
    const f = await fixture(t, "module");
    const parent = await splitFinish(f);
    const created = await f.call("create", undefined, {
      title: "Second spell",
      source_occurrence_id: parent.occurrence,
    });
    assert.equal(created.report.code, "native-clock-continuation-pending");
    const snapshot = await f.call("read_register");
    const exactChange = {
      plan_json: JSON.stringify({
        schemaVersion: 1,
        operationId: "exact-timed-change",
        target: f.target,
        listId: "fixture-list",
        expectedSnapshot: snapshot.report.register.providerSnapshot,
        operation: {
          name: "change",
          taskId: created.report.taskId,
          title: "Changed continuation title",
          notes: "Changed continuation notes",
        },
        policyVersion: "fixture-policy",
      }),
      timing_json: JSON.stringify({
        plan: {
          kind: "minutes",
          date: "2026-08-27",
          minutes: 45,
          basis: "override",
        },
      }),
    };
    const refused = await f.call("apply_plan", undefined, exactChange);
    assert.deepEqual(
      (await f.providerWrites()).map(({ method }) => method),
      ["POST"],
    );
    assert.equal(
      refused.report.code,
      "native-clock-continuation-timing-owned-by-parent",
    );
    assert.equal(
      (await f.readRegister())?.tasks.find(
        ({ taskId }) => taskId === created.report.taskId,
      )?.title,
      "Second spell",
    );
  });

  test("direct create recovers only the retained intent and exact owner-confirmed ID", async (t) => {
    for (const kind of ["module", "research-project"] as const) {
      await t.test(kind, async (child) => {
        const f = await fixture(child, kind);
        const registerBefore = await f.readAuthority();
        const timing = (minutes: number) =>
          JSON.stringify({
            plan: {
              kind: "minutes",
              date: "2026-08-27",
              minutes,
              basis: "override",
            },
          });
        const create = { timing_json: timing(45) };
        const evidence = (
          taskId: string,
          ownerRef = "exact owner readback",
        ) => ({
          ...create,
          reconcile_create_json: JSON.stringify({ taskId, ownerRef }),
        });
        const verified = evidence("created-1");
        const duplicateEvidence = await f.call("create", undefined, {
          ...create,
          reconcile_create_json:
            '{"taskId":"other","taskId":"created-1","ownerRef":"fixture"}',
        });
        assert.equal(
          duplicateEvidence.report.failure.code,
          "invalid-arguments",
        );
        const absent = await f.call("create", undefined, verified);
        assert.equal(absent.report.code, "create-reconciliation-mismatch");
        assert.equal((await f.providerWrites()).length, 0);

        const initial = await f.call("create", "lost-create-id", create);
        assert.equal(initial.failed, true);
        assert.equal(initial.report.outcome, "uncertain");
        assert.equal(initial.report.code, "provider-outcome-unknown");
        assert.equal(initial.report.taskId, null);
        assert.equal(initial.report.plan, undefined);
        assert.equal(await f.readAuthority(), registerBefore);
        const replay = await f.call("create", undefined, create);
        assert.equal(replay.failed, true);
        assert.equal(replay.report.code, "unknown-create-outcome");
        assert.equal(replay.report.operationId, initial.report.operationId);
        const renamed = await f.call("create", undefined, {
          ...create,
          title: "Different work",
        });
        assert.equal(renamed.failed, true);
        assert.equal(renamed.report.code, "operation-id-reused");
        const altered = await f.call("create", undefined, {
          ...verified,
          timing_json: timing(50),
        });
        assert.equal(altered.failed, true);
        assert.equal(altered.report.code, "operation-id-reused");
        assert.equal(altered.report.taskId, null);
        const wrongIntent = await f.call("create", undefined, {
          ...verified,
          notes: "Different evidence",
        });
        assert.equal(wrongIntent.report.code, "operation-id-reused");
        const preimageTask = await f.call(
          "create",
          undefined,
          evidence(taskId),
        );
        assert.equal(
          preimageTask.report.code,
          "create-reconciliation-preimage-conflict",
        );
        assert.equal(preimageTask.report.taskId, null);
        assert.equal(await f.readAuthority(), registerBefore);

        const recovered = await f.call("create", undefined, verified);
        assert.equal(recovered.report.code, "native-clock-pending");
        assert.equal(recovered.report.taskId, "created-1");
        assert.equal(recovered.report.operationId, initial.report.operationId);
        assert.equal(recovered.report.timing.receipt.plan.minutes, 45);
        assert.equal(recovered.report.timing.clock.state, "pending");
        const wrongEvidence = await f.call(
          "create",
          undefined,
          evidence("created-1", "other evidence"),
        );
        assert.equal(
          wrongEvidence.report.code,
          "create-reconciliation-mismatch",
        );
        assert.equal(wrongEvidence.report.taskId, null);
        const recoveredAgain = await f.call("create", undefined, verified);
        assert.equal(recoveredAgain.report.taskId, "created-1");
        assert.equal(
          recoveredAgain.report.timing.receipt.digest,
          recovered.report.timing.receipt.digest,
        );
        assert.deepEqual(
          (await f.providerWrites()).map(({ method }) => method),
          ["POST"],
        );
      });
    }
  });
});
