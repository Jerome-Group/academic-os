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
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
import { sha256 } from "../../src/checksum.js";
import { encodeCanonicalJson } from "../../src/controls/canonical-json.js";
import { configuredTaskRecoveryStore } from "../../src/tasks/configured-task-recovery.js";
import { createFileTaskRefreshReceiptStore } from "../../src/tasks/file-task-refresh-receipt-store.js";
import { createFileTaskRegisterStore } from "../../src/tasks/file-task-register-store.js";
import { createModuleTaskRegisterStore } from "../../src/tasks/module-task-register-store.js";
import { createResearchTaskRegisterStore } from "../../src/tasks/research-task-register-store.js";
import { taskRegisterGeneration } from "../../src/tasks/task-refresh-receipt.js";

const execute = promisify(execFile);
const taskId = "provider-task";
const original = {
  id: taskId,
  title: "Previously observed work",
  status: "needsAction",
  assignmentInfo: {
    surfaceType: "DOCUMENT",
    driveResourceInfo: { driveFileId: "fixture-document" },
  },
};
const changedTitle = "Changed title";

async function fixture(
  t: TestContext,
  kind: "module" | "research-project",
  jsonResearch = false,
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
  const originalRegister = {
    list_id: listId,
    tasks: [{ task_id: taskId, status: "open", title: "Older register title" }],
  };
  const selectorPath = join(
    moduleRoot,
    "00 Module Admin/01 Module Records.json",
  );
  const authorityPath =
    kind === "module"
      ? selectorPath
      : join(
          researchRoot,
          `00 Project Admin/30 Task Register.${jsonResearch ? "json" : "yaml"}`,
        );
  await mkdir(dirname(authorityPath), { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  if (kind === "module") {
    async function seed(role: string, record: unknown) {
      const bytes = `${encodeCanonicalJson({ kind: role, record, schemaVersion: 1 })}\n`;
      const digest = sha256(bytes);
      const path = join(
        moduleRoot,
        ".academic-os/module-records",
        role,
        `${digest}.json`,
      );
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
      return digest;
    }
    await writeFile(
      selectorPath,
      `${encodeCanonicalJson({
        identity: {
          academicYear: "2025-2026",
          code: target.title,
          semester: 1,
        },
        kind: "module-record-selector",
        records: {
          definition: await seed("definition", {
            contract_version: 3,
            module: { code: target.title, title: "Synthetic module" },
            offering: {
              academic_year: "2025-2026",
              semester: 1,
              status: "active",
            },
            schema_version: 2,
          }),
          "source-map": null,
          "task-register": await seed("task-register", originalRegister),
          "textbook-register": null,
        },
        schemaVersion: 1,
      })}\n`,
    );
  } else {
    await writeFile(authorityPath, JSON.stringify(originalRegister));
    if (jsonResearch) {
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
  }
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
        [listId]: [original, { id: "second-task", title: "Another task" }],
      },
      taskPageSizes: { [listId]: 1 },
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
      : jsonResearch
        ? createResearchTaskRegisterStore({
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
        : createFileTaskRegisterStore(
            researchRoot,
            "00 Project Admin/30 Task Register.yaml",
          )
    ).read();
  const listHistory = () => history.list(target);
  async function call(
    operation: "read_register" | "change",
    fault?:
      | "capture-rename"
      | "observe-send"
      | "provider-drift"
      | "duplicate-task",
  ) {
    const request = {
      jsonrpc: "2.0",
      id: "fixture",
      method: "tools/call",
      params: {
        name: `${kind === "module" ? "" : "research_"}tasks_${operation}`,
        arguments: {
          ...(kind === "module"
            ? { semester: "Y1S1", module: target.title }
            : { research_project: target.key }),
          ...(operation === "change"
            ? { task_id: taskId, title: changedTitle }
            : {}),
        },
      },
    };
    const { stdout } = await execute(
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
import { GoogleAuth } from "google-auth-library";
import { createConfiguredOperationsTools, OPERATIONS_SERVER_INFO } from ${JSON.stringify(new URL("../../src/operations/run-operations-server.js", import.meta.url).href)};
import { createMcpDispatcher } from ${JSON.stringify(new URL("../../src/operations/dispatch-mcp-message.js", import.meta.url).href)};
import { configuredTaskRecoveryStore } from ${JSON.stringify(new URL("../../src/tasks/configured-task-recovery.js", import.meta.url).href)};
const fault = process.argv[3];
if (fault === "capture-rename" || fault === "provider-drift" || fault === "duplicate-task") {
  const rename = fs.rename;
  fs.rename = async (from, to) => {
    if (!from.startsWith(${JSON.stringify(`${recoveryDirectory}/.capture-`)}))
      return rename(from, to);
    if (fault === "capture-rename")
      throw new Error("Fixture lost recovery publication");
    await rename(from, to);
    const statePath = ${JSON.stringify(providerPath)};
    const state = JSON.parse(await fs.readFile(statePath, "utf8"));
    const tasks = state.tasks[${JSON.stringify(listId)}];
    const task = tasks.find(({ id }) => id === ${JSON.stringify(taskId)});
    if (fault === "duplicate-task") tasks.push(task);
    else task.assignmentInfo.driveResourceInfo.driveFileId = "changed-assignment-source";
    await fs.writeFile(statePath, JSON.stringify(state));
  };
  syncBuiltinESMExports();
}
if (fault === "observe-send") {
  const history = configuredTaskRecoveryStore(${JSON.stringify(config)});
  const request = GoogleAuth.prototype.request;
  GoogleAuth.prototype.request = async function (options) {
    if (options.method === "PATCH") {
      const versions = await history.list(${JSON.stringify(target)});
      const before = versions.find((version) => version.reason === "before-operation");
      assert.ok(before, "preimage must be durably readable before provider send");
      const snapshot = await history.read(before.snapshotId);
      assert.equal(snapshot.operation, undefined);
      assert.equal(snapshot.live.length, 2);
      assert.equal(snapshot.register.tasks[0].title, "Older register title");
      assert.deepEqual(snapshot.live.find(({ id }) => id === ${JSON.stringify(taskId)}).assignmentInfo, ${JSON.stringify(original.assignmentInfo)});
      assert.equal(snapshot.live.find(({ id }) => id === ${JSON.stringify(taskId)}).title, ${JSON.stringify(original.title)});
    }
    return request.call(this, options);
  };
}
const tools = await createConfiguredOperationsTools(process.argv[1]);
const dispatch = createMcpDispatcher({ tools, serverInfo: OPERATIONS_SERVER_INFO });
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
        },
        timeout: 30_000,
      },
    );
    const response = JSON.parse(stdout);
    assert.equal(response.error, undefined, stdout);
    return {
      failed: response.result.isError,
      report: JSON.parse(response.result.content[0].text),
    };
  }
  const providerWrites = async () => {
    const { requests } = JSON.parse(await readFile(providerPath, "utf8")) as {
      requests?: { method: string }[];
    };
    return (requests ?? []).filter(({ method }) => method !== "GET");
  };
  return {
    target,
    history,
    listHistory,
    receipt,
    readAuthority,
    readRegister,
    recoveryDirectory,
    call,
    providerWrites,
  };
}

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

test("configured Research Operations update the selected JSON register", async (t) => {
  const f = await fixture(t, "research-project", true);
  const result = await f.call("change", "observe-send");
  assert.equal(result.failed, false, JSON.stringify(result));
  assert.equal(result.report.outcome, "applied");
  assert.equal((await f.providerWrites()).length, 1);
  const register = await f.readRegister();
  assert.equal(
    register?.tasks.find((entry) => entry.taskId === taskId)?.title,
    changedTitle,
  );
  assert.equal(
    JSON.parse(await f.readAuthority()).tasks[0].title,
    changedTitle,
  );
  assert.equal((await f.receipt.read())?.freshness, "fresh");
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
      assert.equal(result.report.outcome, "parked", JSON.stringify(result));
      assert.equal(result.failed, true);
      assert.match(
        result.report.failure.message,
        /could not be captured safely/u,
      );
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
      assert.equal(unsafe.report.outcome, "parked", JSON.stringify(unsafe));
    });
  }
});

test("configured direct Task writes park if the provider list changes during capture", async (t) => {
  for (const [fault, message] of [
    ["provider-drift", /changed during recovery capture/u],
    ["duplicate-task", /invalid provider response/u],
  ] as const) {
    await t.test(fault, async (child) => {
      const f = await fixture(child, "module");
      const authority = await f.readAuthority();
      const result = await f.call("change", fault);
      assert.equal((await f.providerWrites()).length, 0);
      assert.equal(result.report.outcome, "parked", JSON.stringify(result));
      assert.match(result.report.failure.message, message);
      const [before] = await f.listHistory();
      assert.ok(before);
      assert.equal(before.reason, "before-operation");
      const snapshot = await f.history.read(before.snapshotId);
      assert.deepEqual(
        snapshot.live.find(({ id }) => id === taskId)?.assignmentInfo,
        original.assignmentInfo,
      );
      assert.equal(await f.readAuthority(), authority);
    });
  }
});

test("configured Module register reads retain private selected history and refresh receipts", async (t) => {
  const f = await fixture(t, "module");
  const before = await f.readAuthority();
  const result = await f.call("read_register");
  assert.equal(result.report.outcome, "read", JSON.stringify(result));
  assert.equal((await f.providerWrites()).length, 0);
  const [summary] = await f.listHistory();
  assert.ok(summary, "successful read must retain private provider history");
  assert.equal(summary.reason, "refresh");
  const snapshot = await f.history.read(summary.snapshotId);
  assert.equal(snapshot.register.tasks[0]?.title, "Older register title");
  assert.deepEqual(
    snapshot.live.find(({ id }) => id === taskId)?.assignmentInfo,
    original.assignmentInfo,
  );
  assert.deepEqual(await f.receipt.read(), result.report.register.receipt);
  assert.ok(result.report.register.receipt.configBinding);
  assert.notEqual(await f.readAuthority(), before);
});
