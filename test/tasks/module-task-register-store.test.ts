import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { taskRegisterPath } from "../../src/contract/task-register.js";
import { createModuleTaskRegisterStore } from "../../src/tasks/module-task-register-store.js";
import { refreshTaskTarget } from "../../src/tasks/refresh-task-registers.js";
import { writeTaskModuleDefinition } from "../fixtures/task-register.js";
import { directTaskFixture } from "../support/direct-task-fixture.js";

const row = {
  task_id: "first",
  title: "Read",
  status: "open",
  provenance: { source: "Chapter.md" },
  annotation: { reading: "optional" },
};
const original = `${JSON.stringify({
  list_id: "list",
  annotation: "keep",
  tasks: [
    row,
    { title: "Draft", status: "open", annotation: "draft-one" },
    {
      task_id: "second",
      title: "Review",
      status: "open",
      annotation: "second",
    },
    { title: "Draft", status: "open", annotation: "draft-two" },
  ],
})}\r\n`;

async function fixture(t: TestContext, contents: string | Buffer = original) {
  const stateRoot = await mkdtemp(join(tmpdir(), "academic-os-module-task-"));
  t.after(() => rm(stateRoot, { recursive: true, force: true }));
  const moduleRoot = join(stateRoot, "XX1234");
  const admin = join(moduleRoot, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  const definition = await writeTaskModuleDefinition(moduleRoot, "XX1234");
  const path = join(moduleRoot, taskRegisterPath);
  await writeFile(path, contents);
  const location = {
    moduleRoot,
    module: "XX1234",
    semester: "Y2S1",
    stateRoot,
  };
  const store = createModuleTaskRegisterStore(location);
  return {
    stateRoot,
    admin,
    moduleRoot,
    definition,
    path,
    store,
    location,
    backupRoot: join(stateRoot, "task-register-backups"),
  };
}

test("a direct register write preserves draft and provider identities, owner fields and exact original bytes", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  const [first, draftOne, second, draftTwo] = register.tasks;
  assert.ok(first && draftOne && second && draftTwo);
  register.tasks = [second, draftOne, first, draftTwo];
  first.status = "completed";
  await f.store.write(register);
  const changed = await readFile(f.path, "utf8");
  const persisted = JSON.parse(changed);
  assert.equal(persisted.annotation, "keep");
  assert.deepEqual(
    persisted.tasks.map((value: { annotation: unknown }) => value.annotation),
    ["second", "draft-one", row.annotation, "draft-two"],
  );
  assert.deepEqual(persisted.tasks[2], { ...row, status: "completed" });
  const files = await readdir(f.backupRoot);
  const backup = files.find((name) => name.endsWith(".original"));
  const receipt = files.find((name) => name.endsWith(".verified.json"));
  assert.ok(backup && receipt);
  assert.equal(await readFile(join(f.backupRoot, backup), "utf8"), original);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(
        JSON.parse(await readFile(join(f.backupRoot, receipt), "utf8")),
      ).filter(([key]) => key.endsWith("Sha256")),
    ),
    {
      originalSha256: sha256(original),
      intendedSha256: sha256(changed),
    },
  );
  assert.ok(files.every((name) => !name.endsWith(".lock")));
  await f.store.write(register);
  assert.deepEqual(await readdir(f.backupRoot), files);
});

test("an unchanged JSON register preserves exact bytes and inode and creates no recovery files", async (t) => {
  const f = await fixture(t);
  const before = await stat(f.path);
  const register = await f.store.read();
  assert.ok(register);
  await f.store.write(register);
  assert.equal(await readFile(f.path, "utf8"), original);
  const after = await stat(f.path);
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeMs, before.mtimeMs);
  await assert.rejects(readdir(f.backupRoot), { code: "ENOENT" });
});

test("both no-op and changed writes refuse edited JSON after reading", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  const edited = ` ${original}`;
  await writeFile(f.path, edited);
  await assert.rejects(f.store.write(register), /changed after it was read/u);
  await assert.rejects(
    f.store.write({ ...register, listId: "other" }),
    /changed after it was read/u,
  );
  assert.equal(await readFile(f.path, "utf8"), edited);
  await assert.rejects(readdir(f.backupRoot), { code: "ENOENT" });
});

test("a configured semester name need not encode the term number", async (t) => {
  const f = await fixture(t);
  const store = createModuleTaskRegisterStore({
    ...f.location,
    semester: "Fall",
  });
  assert.equal((await store.read())?.listId, "list");
});

test("a changed Definition or mismatched configured term stops Task writes", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  await writeTaskModuleDefinition(f.moduleRoot, "XX1234", 2);
  await assert.rejects(f.store.write(register), /Definition changed/u);
  await assert.rejects(f.store.read(), /version or identity differs/u);
  assert.equal(await readFile(f.path, "utf8"), original);
});

test("legacy Module YAML cannot substitute for the fixed JSON register", async (t) => {
  const f = await fixture(t);
  await rm(f.path);
  const legacy = join(f.admin, "30 Task Register.yaml");
  const yaml = "list_id: legacy\ntasks: []\n";
  await writeFile(legacy, yaml);
  assert.equal(await f.store.read(), undefined);
  await f.store.write({ listId: "adopted", tasks: [] });
  assert.deepEqual(JSON.parse(await readFile(f.path, "utf8")), {
    list_id: "adopted",
    tasks: [],
  });
  assert.equal(await readFile(legacy, "utf8"), yaml);
});

test("duplicate keys, duplicate task IDs and invalid UTF-8 are refused without backup or rewrite", async (t) => {
  for (const bytes of [
    Buffer.from('{"tasks":[],"tasks":[]}'),
    Buffer.from(
      JSON.stringify({
        list_id: "list",
        tasks: [row, { ...row, title: "other" }],
      }),
    ),
    Buffer.concat([Buffer.from(original), Buffer.from([0xff])]),
  ]) {
    const f = await fixture(t, bytes);
    await assert.rejects(f.store.read(), /Task register/u);
    await assert.rejects(f.store.write({ tasks: [] }), /Task register/u);
    assert.deepEqual(await readFile(f.path), bytes);
    await assert.rejects(readdir(f.backupRoot), { code: "ENOENT" });
  }
});

test("refuses silent row deletion and blank source references", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  register.tasks.pop();
  await assert.rejects(f.store.write(register), /unmatched existing rows/u);
  const originalRegister = await f.store.read();
  assert.ok(originalRegister?.tasks[0]);
  originalRegister.tasks[0].provenance = { source: "   " };
  await assert.rejects(
    f.store.write(originalRegister),
    /fails Module conformance/u,
  );
  assert.equal(await readFile(f.path, "utf8"), original);
});

test("a symlink cannot become Task Register authority", async (t) => {
  const f = await fixture(t);
  const outside = join(f.stateRoot, "outside.json");
  await writeFile(outside, original);
  await rm(f.path);
  await symlink(outside, f.path);
  await assert.rejects(
    f.store.read(),
    /ordinary directories and a regular file/u,
  );
  assert.equal(await readFile(outside, "utf8"), original);
});

test("an existing recovery lock blocks writes and its data stays intact", async (t) => {
  const f = await fixture(t);
  await mkdir(f.backupRoot, { mode: 0o700 });
  const lockName = `${sha256(await realpath(f.path))}.lock`;
  const lock = join(f.backupRoot, lockName);
  const register = await f.store.read();
  assert.ok(register);
  await writeFile(lock, "synthetic interrupted writer", {
    flag: "wx",
    mode: 0o600,
  });
  await assert.rejects(f.store.read(), /active or interrupted/u);
  await assert.rejects(f.store.write(register), /active or interrupted/u);
  await assert.rejects(
    f.store.write({ ...register, listId: "other" }),
    /active or interrupted/u,
  );
  assert.equal(await readFile(f.path, "utf8"), original);
  assert.equal(await readFile(lock, "utf8"), "synthetic interrupted writer");
  assert.deepEqual(await readdir(f.backupRoot), [lockName]);
});

test("private storage permission denial is distinct from an active writer", {
  skip: process.getuid?.() === 0 || process.platform === "win32",
}, async (t) => {
  const f = await fixture(t);
  await mkdir(f.backupRoot, { mode: 0o700 });
  await chmod(f.backupRoot, 0o500);
  try {
    const register = await f.store.read();
    assert.ok(register);
    await assert.rejects(
      f.store.write({ ...register, listId: "other" }),
      /recovery lock could not be created/u,
    );
    assert.equal(await readFile(f.path, "utf8"), original);
    assert.deepEqual(await readdir(f.backupRoot), []);
  } finally {
    await chmod(f.backupRoot, 0o700);
  }
});

async function duringRename(
  t: TestContext,
  edit: () => void,
  attempt: () => Promise<void>,
) {
  const spawn = childProcess.spawn;
  const mock = t.mock.method(
    childProcess,
    "spawn",
    (...args: Parameters<typeof spawn>) => {
      if (args[0].endsWith("/native-rename")) edit();
      return spawn(...args);
    },
  );
  syncBuiltinESMExports();
  try {
    await attempt();
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
}

test("an atomic owner replacement before exchange refuses publication and permits a clean retry", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  const edited = original.replace("Read", "Owner edit");
  const proposal = join(f.admin, "owner.tmp");
  await writeFile(proposal, edited);
  await duringRename(
    t,
    () => renameSync(proposal, f.path),
    () =>
      assert.rejects(
        f.store.write({ ...register, listId: "other" }),
        /refused during target/u,
      ),
  );
  assert.equal(await readFile(f.path, "utf8"), edited);
  assert.ok(
    (await readdir(f.backupRoot)).every((name) => !name.endsWith(".lock")),
  );
  assert.ok((await readdir(f.admin)).every((name) => !name.endsWith(".tmp")));
  const next = await f.store.read();
  assert.ok(next);
  await f.store.write({ ...next, listId: "other" });
  assert.equal((await f.store.read())?.tasks[0]?.title, "Owner edit");
});

test("an edit arriving after the last read is captured and blocks the next write", async (t) => {
  const f = await fixture(t);
  const register = await f.store.read();
  assert.ok(register);
  const edit = original.replace("Read", "Owner edit");
  await duringRename(
    t,
    () => writeFileSync(f.path, edit),
    () =>
      assert.rejects(
        f.store.write({ ...register, listId: "replaced" }),
        /changed during publication/u,
      ),
  );
  const files = await readdir(f.backupRoot);
  assert.equal(
    files.some((name) => name.endsWith(".verified.json")),
    false,
  );
  const journal = files.find((name) => name.endsWith(".json"));
  assert.ok(journal);
  const evidence = JSON.parse(
    await readFile(join(f.backupRoot, journal), "utf8"),
  );
  assert.equal(await readFile(evidence.capturePath, "utf8"), edit);
  assert.equal(await readFile(evidence.backup, "utf8"), original);
  await assert.rejects(f.store.read(), /active or interrupted/u);
  const second = createModuleTaskRegisterStore(f.location);
  await assert.rejects(second.read(), /active or interrupted/u);
  const target = {
    identity: { kind: "module" as const, key: "Y2S1/XX1234", title: "XX1234" },
    registerStore: second,
  };
  let calls = 0;
  const provider = async (): Promise<never> => {
    calls++;
    throw new Error("Unresolved Task reconciliation reached the provider.");
  };
  const reader = { listTasks: provider };
  const pull = await refreshTaskTarget(target, reader);
  assert.equal(pull.freshness, "stale");
  assert.match(pull.failure?.message ?? "", /active or interrupted/u);
  const apply = directTaskFixture(
    t,
    {
      reader,
      writer: {
        createTask: provider,
        readTask: provider,
        patchTask: provider,
        deleteTask: provider,
      },
    },
    target,
  );
  await assert.rejects(
    apply({
      target,
      operation: { name: "create", title: "Hold", doDate: "2026-08-27" },
      options: { sourceOccurrenceId: "fixture/hold-1" },
    }),
    /selected Task register could not be read/u,
  );
  assert.equal(calls, 0);
  await assert.rejects(
    second.write({ ...register, listId: "replaced" }),
    /active or interrupted/u,
  );
});

test("Task backups never follow a private-state link to a sibling", async (t) => {
  const f = await fixture(t);
  const sibling = join(f.stateRoot, "Other");
  await mkdir(sibling, { mode: 0o700 });
  await symlink(sibling, f.backupRoot);
  const register = await f.store.read();
  assert.ok(register);
  await assert.rejects(
    f.store.write({ ...register, listId: "replaced" }),
    /ordinary private directory/u,
  );
  assert.deepEqual(await readdir(sibling), []);
  assert.equal(await readFile(f.path, "utf8"), original);
});
