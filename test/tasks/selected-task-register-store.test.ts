import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  createMcpDispatcher,
  createTaskTools,
} from "../../src/operations/index.js";
import { createDeferredTaskRegisterStore } from "../../src/tasks/deferred-task-register-store.js";
import { createModuleTaskRegisterStore } from "../../src/tasks/module-task-register-store.js";
import { createFakeTaskList } from "../support/fake-task-list.js";

const moduleCode = "AB1234";
const listId = "selected-fixture-list";
const taskId = "existing-provider-task";
const record = {
  legacy_extension: "retain register metadata",
  list_id: listId,
  tasks: [
    {
      do_date: "2026-08-21",
      historical_marker: "retain row metadata",
      notes: "preserve this note",
      provenance: { assessment: "Midterm" },
      status: "open",
      task_id: taskId,
      title: "Read chapter",
    },
  ],
};
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const hash = (bytes: string) =>
  createHash("sha256").update(bytes).digest("hex");

async function fixture(t: TestContext) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "academic-os-selected-task-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = join(root, "Drive", "Modules", "Y1S1", moduleCode);
  const stateRoot = join(root, "state");
  const admin = join(moduleRoot, "00 Module Admin");
  const selectorPath = join(admin, "01 Module Records.json");
  const legacy = join(admin, "30 Task Register.yaml");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  await writeFile(legacy, line(record));
  const pathFor = (role: string, digest: string) =>
    join(moduleRoot, ".academic-os/module-records", role, `${digest}.json`);
  const seed = async (kind: string, value: unknown) => {
    const bytes = line({ kind, record: value, schemaVersion: 1 });
    const digest = hash(bytes);
    const path = pathFor(kind, digest);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { digest, path, bytes };
  };
  const definition = await seed("definition", {
    contract_version: 3,
    module: { code: moduleCode, title: "Synthetic module" },
    offering: { academic_year: "2025-2026", semester: 1, status: "past" },
    schema_version: 2,
  });
  const source = await seed("task-register", record);
  const selector = {
    identity: { academicYear: "2025-2026", code: moduleCode, semester: 1 },
    kind: "module-record-selector",
    records: {
      definition: definition.digest,
      "source-map": null,
      "task-register": source.digest,
      "textbook-register": null,
    },
    schemaVersion: 1,
  };
  const location = {
    moduleRoot,
    module: moduleCode,
    semester: "Y1S1",
    stateRoot,
  };
  const create = () => createModuleTaskRegisterStore(location);
  async function selectedTask() {
    const value = JSON.parse(await readFile(selectorPath, "utf8"));
    const bytes = await readFile(
      pathFor("task-register", value.records["task-register"]),
      "utf8",
    );
    assert.equal(hash(bytes), value.records["task-register"]);
    return JSON.parse(bytes).record;
  }
  return {
    root,
    create,
    stateRoot,
    selectorPath,
    selector,
    seed,
    legacy,
    source,
    location,
    selectedTask,
  };
}

test("matches YAML semantics and keeps the unknown raw content, selector history, and stable task identity", async (t) => {
  const {
    create,
    selectorPath,
    selector,
    legacy,
    source,
    stateRoot,
    selectedTask,
  } = await fixture(t);
  const yaml = await create().read();
  await writeFile(selectorPath, line(selector));
  const first = create();
  const second = create();
  const prior = await first.read();
  assert.deepEqual(prior, yaml);
  assert.ok(prior?.tasks[0]);
  assert.deepEqual(await second.read(), prior);
  const updated = {
    ...prior,
    tasks: [{ ...prior.tasks[0], title: "Revised title" }],
  };
  await first.write(updated);
  const persisted = await selectedTask();
  assert.equal(persisted.legacy_extension, record.legacy_extension);
  assert.deepEqual(persisted.tasks, [
    { ...record.tasks[0], title: "Revised title" },
  ]);
  assert.equal(await readFile(source.path, "utf8"), source.bytes);
  assert.equal(await readFile(legacy, "utf8"), line(record));

  const identity = await lstat(selectorPath);
  await first.write(updated);
  assert.equal((await lstat(selectorPath)).ino, identity.ino);
  await assert.rejects(second.write(prior), /authority changed/u);
  assert.equal((await selectedTask()).tasks[0].title, "Revised title");
  assert.equal(
    (await readdir(join(stateRoot, "module-record-mutations"))).length,
    1,
  );
});

test("native ownership or a competing selector refuses both Task reads and writes", async (t) => {
  const { create, selectorPath, selector, legacy } = await fixture(t);
  const original = await create().read();
  assert.ok(original);
  const store = create();
  await store.read();
  await writeFile(join(dirname(selectorPath), "00 Module.json"), "{}\n");
  await assert.rejects(store.read(), /Native control publication owns/u);
  await assert.rejects(
    store.write(original),
    /Native control publication owns/u,
  );
  await writeFile(selectorPath, line(selector));
  await assert.rejects(store.read(), /Two incompatible/u);
  await assert.rejects(store.write(original), /Two incompatible/u);
  assert.equal(await readFile(legacy, "utf8"), line(record));
  assert.equal(await readFile(selectorPath, "utf8"), line(selector));
});

async function runRegisterWrite(
  root: string,
  location: Parameters<typeof createModuleTaskRegisterStore>[0],
  intercept: string,
) {
  const hook = join(root, "interrupt.mjs");
  await writeFile(
    hook,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
${intercept}
syncBuiltinESMExports();
`,
  );
  const storeUrl = new URL(
    "../../src/tasks/module-task-register-store.js",
    import.meta.url,
  );
  const child = `import {createModuleTaskRegisterStore} from ${JSON.stringify(storeUrl.href)};
const store=createModuleTaskRegisterStore(${JSON.stringify(location)});
const register=(await store.read()) ?? { listId: ${JSON.stringify(listId)}, tasks: [] };
if (register.tasks[0]) register.tasks[0].notes="Completed local recovery";
await store.write(register);
`;
  return new Promise<{
    status: number | null;
    signal: NodeJS.Signals | null;
  }>((resolve, reject) => {
    const processHandle = spawn(
      process.execPath,
      ["--input-type=module", "-e", child],
      {
        timeout: 20_000,
        env: {
          ...process.env,
          NODE_OPTIONS: `--import=${pathToFileURL(hook).href}`,
        },
      },
    );
    processHandle.once("error", reject);
    processHandle.once("close", (status, signal) =>
      resolve({ status, signal }),
    );
  });
}

async function interruptRegisterWrite(
  root: string,
  location: Parameters<typeof createModuleTaskRegisterStore>[0],
  intercept: string,
) {
  const result = await runRegisterWrite(root, location, intercept);
  assert.equal(result.signal, "SIGKILL");
}

for (const kind of ["intent", "candidate"] as const) {
  test(`interrupted ${kind} bytes do not block an unchanged Task Register retry`, {
    skip: process.platform === "win32",
  }, async (t) => {
    const {
      root,
      location,
      stateRoot,
      create,
      selectorPath,
      selector,
      selectedTask,
    } = await fixture(t);
    await writeFile(selectorPath, line(selector));
    const directory =
      kind === "intent"
        ? join(stateRoot, "module-record-mutations")
        : join(
            location.moduleRoot,
            ".academic-os/module-records/task-register",
          );
    await interruptRegisterWrite(
      root,
      location,
      `
const open = fs.open;
fs.open = async (path, flags, ...rest) => {
  const file = await open(path, flags, ...rest);
  if (flags === "wx" && String(path).startsWith(${JSON.stringify(`${directory}/`)})) {
    const write = file.writeFile.bind(file);
    file.writeFile = async (bytes) => {
      await write(bytes.subarray(0, Math.floor(bytes.byteLength / 2)));
      await file.sync();
      process.kill(process.pid, "SIGKILL");
    };
  }
  return file;
};
`,
    );
    assert.equal(await readFile(selectorPath, "utf8"), line(selector));
    const retry = create();
    const current = await retry.read();
    assert.ok(current?.tasks[0]);
    await retry.write({
      ...current,
      tasks: [{ ...current.tasks[0], notes: "Completed local recovery" }],
    });
    assert.equal(
      (await selectedTask()).tasks[0].notes,
      "Completed local recovery",
    );
    const pending = (await readdir(directory)).filter((file) =>
      file.startsWith(".record-write-"),
    );
    assert.equal(pending.length, 1);
  });
}

test("a killed process after candidate staging can resume without replacing the retained candidate", {
  skip: process.platform === "win32",
}, async (t) => {
  const { root, create, selectorPath, selector, location, selectedTask } =
    await fixture(t);
  await writeFile(selectorPath, line(selector));
  await interruptRegisterWrite(
    root,
    location,
    `
const rename = fs.rename;
fs.rename = async (from, to) => {
  if (to === ${JSON.stringify(selectorPath)}) process.kill(process.pid, "SIGKILL");
  await rename(from, to);
};
`,
  );
  assert.equal(await readFile(selectorPath, "utf8"), line(selector));
  const directory = join(
    location.moduleRoot,
    ".academic-os/module-records/task-register",
  );
  const candidate = (await readdir(directory)).find(
    (name) => name !== `${selector.records["task-register"]}.json`,
  );
  assert.ok(candidate);
  const original = await lstat(join(directory, candidate));
  const retry = create();
  const current = await retry.read();
  assert.ok(current?.tasks[0]);
  await retry.write({
    ...current,
    tasks: [{ ...current.tasks[0], notes: "Completed local recovery" }],
  });
  assert.equal((await lstat(join(directory, candidate))).ino, original.ino);
  assert.equal(
    (await selectedTask()).tasks[0].notes,
    "Completed local recovery",
  );
});

test("an interrupted exclusive candidate install reuses its content and releases the exact temporary link", {
  skip: process.platform === "win32",
}, async (t) => {
  const { root, create, selectorPath, selector, location, selectedTask } =
    await fixture(t);
  await writeFile(selectorPath, line(selector));
  const directory = join(
    location.moduleRoot,
    ".academic-os/module-records/task-register",
  );
  await interruptRegisterWrite(
    root,
    location,
    `
const link = fs.link;
fs.link = async (from, to) => {
  await link(from, to);
  if (String(to).startsWith(${JSON.stringify(`${directory}/`)}))
    process.kill(process.pid, "SIGKILL");
};
`,
  );
  assert.equal(await readFile(selectorPath, "utf8"), line(selector));
  const names = await readdir(directory);
  const pending = names.find((name) => name.startsWith(".record-write-"));
  const existing = `${selector.records["task-register"]}.json`;
  const exact = names.find(
    (name) => name.endsWith(".json") && name !== existing,
  );
  assert.ok(pending && exact);
  const candidate = join(directory, exact);
  const before = await lstat(candidate);
  assert.equal(before.nlink, 2);
  assert.equal((await lstat(join(directory, pending))).ino, before.ino);
  const retry = create();
  const current = await retry.read();
  assert.ok(current?.tasks[0]);
  await retry.write({
    ...current,
    tasks: [{ ...current.tasks[0], notes: "Completed local recovery" }],
  });
  assert.equal((await lstat(candidate)).ino, before.ino);
  assert.equal((await lstat(candidate)).nlink, 1);
  assert.deepEqual((await readdir(directory)).sort(), [exact, existing].sort());
  assert.equal(
    (await selectedTask()).tasks[0].notes,
    "Completed local recovery",
  );
});

test("first selected Task Register syncs both new directory entries before selector publication", async (t) => {
  const {
    root,
    location,
    source,
    stateRoot,
    selectorPath,
    selector,
    selectedTask,
  } = await fixture(t);
  await rm(dirname(source.path), { recursive: true });
  await writeFile(
    selectorPath,
    line({
      ...selector,
      records: { ...selector.records, "task-register": null },
    }),
  );
  const expectedParents = [
    stateRoot,
    join(location.moduleRoot, ".academic-os/module-records"),
  ];
  const result = await runRegisterWrite(
    root,
    location,
    `
const expected = ${JSON.stringify(expectedParents)};
const synced = new Set();
const open = fs.open;
const rename = fs.rename;
fs.open = async (path, ...args) => {
  const file = await open(path, ...args);
  if (expected.includes(path)) {
    const sync = file.sync.bind(file);
    file.sync = async () => {
      await sync();
      synced.add(path);
    };
  }
  return file;
};
fs.rename = async (from, to) => {
  if (to === ${JSON.stringify(selectorPath)} && expected.some(path => !synced.has(path))) {
    throw new Error("Directory entry was not synced before selector replacement");
  }
  await rename(from, to);
};
`,
  );
  assert.deepEqual(result, { status: 0, signal: null });
  assert.deepEqual(await selectedTask(), { list_id: listId, tasks: [] });
});

test("configured Task MCP refuses a matching wrong-term Definition and selector before provider access", async (t) => {
  const { root, stateRoot, selectorPath, selector, seed, legacy } =
    await fixture(t);
  const otherTerm = await seed("definition", {
    contract_version: 3,
    module: { code: moduleCode, title: "Fixture in the other term" },
    offering: { academic_year: "2025-2026", semester: 2, status: "past" },
    schema_version: 2,
  });
  const wrong = line({
    ...selector,
    identity: { ...selector.identity, semester: 2 },
    records: { ...selector.records, definition: otherTerm.digest },
  });
  await writeFile(selectorPath, wrong);
  const list = createFakeTaskList({ listId, tasks: [] });
  let providerCalls = 0;
  const tools = createTaskTools({
    target: ({ semester, module }) => ({
      semester,
      module,
      registerStore: createDeferredTaskRegisterStore({
        driveMount: join(root, "Drive"),
        stateRoot,
        semester,
        module,
        semesterRoots: { Y1S1: "Modules/Y1S1" },
      }),
    }),
    reader: {
      listTasks: async (input) => {
        providerCalls++;
        return list.reader.listTasks(input);
      },
    },
    writer: {
      ...list.writer,
      patchTask: async (input) => {
        providerCalls++;
        return list.writer.patchTask(input);
      },
    },
  });
  const dispatch = createMcpDispatcher({
    tools,
    serverInfo: { name: "academic-os", title: "Academic OS", version: "2.1.0" },
  });
  for (const [name, extra] of [
    ["tasks_read_register", {}],
    ["tasks_change", { task_id: taskId, title: "Unexpected provider edit" }],
  ] as const) {
    const response = await dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: { semester: "Y1S1", module: moduleCode, ...extra },
      },
    });
    assert.ok(response && !response.error);
    assert.equal(providerCalls, 0);
    const result = response.result as {
      isError: boolean;
      content: { text: string }[];
    };
    assert.equal(result.isError, true);
    assert.match(
      result.content[0]?.text ?? "",
      /differs from configured semester Y1S1/u,
    );
  }
  assert.equal(await readFile(selectorPath, "utf8"), wrong);
  assert.equal(await readFile(legacy, "utf8"), line(record));
});

test("MCP refresh catches up a confirmed provider change after a stale selector without resending it", async (t) => {
  const { create, selectorPath, selector, seed, selectedTask } =
    await fixture(t);
  await writeFile(selectorPath, line(selector));
  const textbook = await seed("textbook-register", { extractions: [] });
  const competing = line({
    ...selector,
    records: { ...selector.records, "textbook-register": textbook.digest },
  });
  const list = createFakeTaskList({
    listId,
    tasks: [
      {
        id: taskId,
        title: "Read chapter",
        status: "needsAction",
        due: "2026-08-21T00:00:00.000Z",
        notes: "preserve this note",
      },
    ],
  });
  let mutations = 0;
  const tools = createTaskTools({
    target: ({ semester, module }) => ({
      semester,
      module,
      registerStore: create(),
    }),
    reader: {
      listTasks: async (input) => {
        const tasks = await list.reader.listTasks(input);
        if (
          mutations === 1 &&
          (await readFile(selectorPath, "utf8")) === line(selector)
        )
          await writeFile(selectorPath, competing);
        return tasks;
      },
    },
    writer: {
      ...list.writer,
      patchTask: async (input) => {
        mutations += 1;
        await list.writer.patchTask(input);
      },
    },
  });
  const dispatch = createMcpDispatcher({
    tools,
    serverInfo: { name: "academic-os", title: "Academic OS", version: "2.1.0" },
  });
  const call = async (name: string, args: Record<string, string>) => {
    const response = await dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: { semester: "Y1S1", module: moduleCode, ...args },
      },
    });
    assert.ok(response && !response.error);
    const result = response.result as {
      isError: boolean;
      content: { text: string }[];
    };
    const [content] = result.content;
    assert.ok(content);
    assert.equal(result.isError, false, content.text);
    return JSON.parse(content.text);
  };
  const applied = await call("tasks_change", {
    task_id: taskId,
    title: "Accepted provider title",
  });
  assert.equal(applied.outcome, "applied");
  assert.equal(applied.taskId, taskId);
  assert.equal(applied.register.freshness, "stale");
  assert.equal((await selectedTask()).tasks[0].title, "Read chapter");
  const refresh = await call("tasks_read_register", {});
  assert.equal(refresh.outcome, "read");
  assert.equal(refresh.register.freshness, "fresh");
  assert.equal(
    (await selectedTask()).tasks[0].title,
    "Accepted provider title",
  );
  assert.equal(mutations, 1);
  assert.equal(
    JSON.parse(await readFile(selectorPath, "utf8")).records[
      "textbook-register"
    ],
    textbook.digest,
  );
});
