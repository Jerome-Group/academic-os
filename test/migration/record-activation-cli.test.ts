import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { withJournalMutationOwner } from "../../src/journal-mutation-owner.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const hash = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const definition = `# exact owner annotation\nschema_version: 2\ncontract_version: 3\nmodule:\n  code: AB1234\n  title: Fixture\noffering:\n  academic_year: 2025-2026\n  semester: 1\n  status: past\n`;
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "record-activation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const drive = join(root, "Drive"),
    state = join(root, "state"),
    module = join(drive, "Modules", "Y1S1", "AB1234"),
    admin = join(module, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const source = join(admin, "10 Module Definition.yaml"),
    selector = join(admin, "01 Module Records.json"),
    config = join(root, "config.json");
  await writeFile(source, definition);
  await writeFile(
    config,
    JSON.stringify({
      driveMount: drive,
      stateRoot: state,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Modules/Y1S1", status: "active", modules: ["AB1234"] },
      },
    }),
  );
  const args = [
    "--config",
    config,
    "--semester",
    "Y1S1",
    "--module",
    "AB1234",
    "--json",
  ];
  const stage = async () => {
    const result = await runCli("migration", "stage-records", ...args);
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    const report = JSON.parse(result.stdout);
    return {
      report,
      directory: join(state, "module-record-activations", report.planSha256),
    };
  };
  const applyArgs = (digest: string) => [
    "migration",
    "apply-records",
    ...args,
    "--plan-sha256",
    digest,
  ];
  const hook = async (code: string) => {
    const path = join(root, "hook.mjs");
    await writeFile(
      path,
      `import fs from "node:fs/promises";\nimport {syncBuiltinESMExports} from "node:module";\n${code}\nsyncBuiltinESMExports();\n`,
    );
    return { NODE_OPTIONS: `--import=${pathToFileURL(path).href}` };
  };
  return {
    root,
    drive,
    state,
    module,
    admin,
    source,
    selector,
    config,
    args,
    stage,
    applyArgs,
    hook,
  };
}
test("compiled stage/apply preserves raw legacy bytes, optional absence and exact private receipts", async (t) => {
  const f = await fixture(t);
  const { report, directory } = await f.stage();
  assert.deepEqual((await f.stage()).report, report);
  assert.equal(
    await readFile(join(directory, "definition.yaml"), "utf8"),
    definition,
  );
  const planBytes = await readFile(join(directory, "plan.json"));
  assert.equal(hash(planBytes), report.planSha256);
  const plan = JSON.parse(planBytes.toString());
  assert.equal(plan.selector.identity.academicYear, "2025-2026");
  assert.equal(plan.selector.records["task-register"], null);
  assert.equal(
    plan.assertions.find((x: { path: string }) =>
      x.path.endsWith("Task Register.yaml"),
    ).sha256,
    null,
  );
  assert.equal((await lstat(directory)).mode & 0o777, 0o700);
  await assert.rejects(lstat(f.selector));
  const applied = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(applied.exitCode, 0, applied.stdout + applied.stderr);
  assert.equal(JSON.parse(applied.stdout).outcome, "selected");
  const selector = await readFile(f.selector),
    inode = (await lstat(f.selector)).ino;
  assert.equal(hash(selector), report.selectorSha256);
  const candidate = await readFile(join(directory, "definition.json"));
  assert.equal(
    await readFile(
      join(
        f.module,
        ".academic-os/module-records/definition",
        `${hash(candidate)}.json`,
      ),
      "utf8",
    ),
    candidate.toString(),
  );
  const receipt = JSON.parse(
    await readFile(join(directory, "receipt.json"), "utf8"),
  );
  assert.equal(receipt.before.authority, "legacy");
  assert.deepEqual(receipt.before.sources, receipt.after.sources);
  const repeated = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(repeated.exitCode, 0, repeated.stdout);
  assert.equal(JSON.parse(repeated.stdout).outcome, "already-selected");
  assert.equal((await lstat(f.selector)).ino, inode);
  assert.equal(await readFile(f.source, "utf8"), definition);
});

test("configured activation refuses an initially mismatched offering before retaining a plan", async (t) => {
  const f = await fixture(t);
  const otherTerm = definition.replace("semester: 1", "semester: 2");
  await writeFile(f.source, otherTerm);
  const result = await runCli("migration", "stage-records", ...f.args);
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /offering differs from configured semester Y1S1/u,
  );
  await assert.rejects(lstat(join(f.state, "module-record-activations")), {
    code: "ENOENT",
  });
  await assert.rejects(lstat(f.selector), { code: "ENOENT" });
  assert.equal(await readFile(f.source, "utf8"), otherTerm);
});

test("configured apply refuses a byte-bound stage containing the wrong offering", async (t) => {
  const f = await fixture(t);
  const config = JSON.parse(await readFile(f.config, "utf8"));
  const otherTerm = definition.replace("semester: 1", "semester: 2");
  await writeFile(f.source, otherTerm);
  await writeFile(
    f.config,
    JSON.stringify({
      ...config,
      activeSemester: "Y1S2",
      semesters: { Y1S2: config.semesters.Y1S1 },
    }),
  );
  const staged = await runCli(
    "migration",
    "stage-records",
    ...f.args.map((arg) => (arg === "Y1S1" ? "Y1S2" : arg)),
  );
  assert.equal(staged.exitCode, 0, staged.stdout + staged.stderr);
  const stageRoot = join(f.state, "module-record-activations");
  const original = join(stageRoot, JSON.parse(staged.stdout).planSha256);
  const plan = JSON.parse(await readFile(join(original, "plan.json"), "utf8"));
  assert.equal(plan.selector.identity.semester, 2);
  const staleBytes = `${JSON.stringify({ ...plan, semester: "Y1S1" })}\n`;
  const staleDigest = hash(staleBytes);
  const stale = join(stageRoot, staleDigest);
  await rename(original, stale);
  await writeFile(join(stale, "plan.json"), staleBytes);
  await writeFile(f.config, JSON.stringify(config));

  const result = await runCli(...f.applyArgs(staleDigest));
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  await assert.rejects(lstat(f.selector), { code: "ENOENT" });
  await assert.rejects(lstat(join(stale, "apply-intent.json")), {
    code: "ENOENT",
  });
  assert.match(
    result.stdout,
    /Staged offering differs from configured semester Y1S1/u,
  );
  assert.equal(await readFile(join(stale, "plan.json"), "utf8"), staleBytes);
  assert.equal(await readFile(f.source, "utf8"), otherTerm);
});
for (const change of [
  "bytes",
  "metadata",
  "presence",
  "native",
  "legacy-json",
  "offering",
  "stage-corrupt",
  "plan-corrupt",
  "competing-selector",
])
  test(`compiled activation refuses ${change}`, async (t) => {
    const f = await fixture(t);
    if (change === "metadata") {
      await chmod(f.source, 0o644);
      assert.equal((await lstat(f.source)).mode & 0o777, 0o644);
    }
    const { report, directory } = await f.stage();
    if (change === "metadata") {
      await chmod(f.source, 0o600);
      assert.equal((await lstat(f.source)).mode & 0o777, 0o600);
    }
    if (change === "bytes")
      await writeFile(f.source, definition + "# changed\n");
    if (change === "presence")
      await writeFile(join(f.admin, "30 Task Register.yaml"), "tasks: []\n");
    if (change === "native")
      await writeFile(join(f.admin, "00 Module.json"), "{}\n");
    if (change === "legacy-json")
      await writeFile(join(f.admin, "10 Module Definition.json"), "{}\n");
    if (change === "offering")
      await writeFile(f.source, definition.replace("2025-2026", "2026-2027"));
    if (change === "stage-corrupt")
      await writeFile(join(directory, "definition.json"), "{}\n");
    if (change === "plan-corrupt")
      await writeFile(join(directory, "plan.json"), "{}\n");
    if (change === "competing-selector") await writeFile(f.selector, "{}\n");
    const refused = await runCli(...f.applyArgs(report.planSha256));
    assert.equal(refused.exitCode, 2, refused.stdout);
    if (change !== "competing-selector")
      await assert.rejects(lstat(f.selector), { code: "ENOENT" });
    if (change === "metadata") {
      assert.match(
        refused.stdout,
        /metadata or authority changed after staging/u,
      );
      await assert.rejects(lstat(join(directory, "apply-intent.json")), {
        code: "ENOENT",
      });
    }
    assert.equal(
      await readFile(f.source, "utf8"),
      change === "bytes"
        ? definition + "# changed\n"
        : change === "offering"
          ? definition.replace("2025-2026", "2026-2027")
          : definition,
    );
  });
test("interrupted private staging resumes without exposing a selector", async (t) => {
  const f = await fixture(t);
  const env = await f.hook(
    `const link=fs.link; fs.link=async(a,b)=>{ await link(a,b); if (b.endsWith("definition.yaml") && b.includes("module-record-activations")) process.kill(process.pid,"SIGKILL"); };`,
  );
  const interrupted = await runCliWithEnvironment(
    env,
    "migration",
    "stage-records",
    ...f.args,
  );
  assert.equal(interrupted.exitCode, -1);
  await assert.rejects(lstat(f.selector));
  const { report } = await f.stage();
  const applied = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(applied.exitCode, 0, applied.stdout);
});
test("interrupted exclusive record publication reuses the exact inode then selects", async (t) => {
  const f = await fixture(t);
  const { report, directory } = await f.stage();
  const plan = JSON.parse(await readFile(join(directory, "plan.json"), "utf8"));
  const destination = join(
    f.module,
    ".academic-os/module-records/definition",
    `${plan.selector.records.definition}.json`,
  );
  const env = await f.hook(
    `const link=fs.link; fs.link=async(a,b)=>{ await link(a,b); if (b===${JSON.stringify(destination)}) process.kill(process.pid,"SIGKILL"); };`,
  );
  const interrupted = await runCliWithEnvironment(
    env,
    ...f.applyArgs(report.planSha256),
  );
  assert.equal(interrupted.exitCode, -1);
  const inode = (await lstat(destination)).ino;
  assert.equal((await lstat(destination)).nlink, 2);
  await assert.rejects(lstat(f.selector));
  const applied = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(applied.exitCode, 0, applied.stdout);
  assert.equal((await lstat(destination)).ino, inode);
  assert.equal((await lstat(destination)).nlink, 1);
});
test("withholds selection when a source changes after candidate installation", async (t) => {
  const f = await fixture(t);
  const { report } = await f.stage();
  const env = await f.hook(
    `const link=fs.link; fs.link=async(a,b)=>{ await link(a,b); if (b.includes(".academic-os/module-records/definition/")) await fs.writeFile(${JSON.stringify(f.source)},${JSON.stringify(definition + "# raced\n")}); };`,
  );
  const refused = await runCliWithEnvironment(
    env,
    ...f.applyArgs(report.planSha256),
  );
  assert.equal(refused.exitCode, 2, refused.stdout);
  await assert.rejects(lstat(f.selector));
  assert.match(refused.stdout, /changed after staging/u);
});
test("withholds the activation receipt after selector installation until the exact source is restored", async (t) => {
  const f = await fixture(t);
  const sourceTime = new Date("2025-01-01T00:00:00Z");
  await utimes(f.source, sourceTime, sourceTime);
  const { report, directory } = await f.stage();
  const args = f.applyArgs(report.planSha256);
  const receiptPath = join(directory, "receipt.json");
  const intentPath = join(directory, "apply-intent.json");
  const changed = `${definition}# changed after selector link\n`;
  const env = await f.hook(`
    const link = fs.link;
    fs.link = async (from, to) => {
      await link(from, to);
      if (to === ${JSON.stringify(f.selector)})
        await fs.writeFile(${JSON.stringify(f.source)}, ${JSON.stringify(changed)});
    };
  `);

  const refused = await runCliWithEnvironment(env, ...args);
  const selector = await readFile(f.selector);
  const selected = await lstat(f.selector);
  const intent = await readFile(intentPath);
  assert.equal(hash(selector), report.selectorSha256);
  assert.equal(await readFile(f.source, "utf8"), changed);
  assert.equal(refused.exitCode, 2, refused.stdout + refused.stderr);
  assert.match(refused.stdout, /changed after staging/u);
  await assert.rejects(lstat(receiptPath), { code: "ENOENT" });

  const repeated = await runCli(...args);
  assert.equal(repeated.exitCode, 2, repeated.stdout + repeated.stderr);
  assert.match(repeated.stdout, /changed after staging/u);
  assert.equal(await readFile(f.source, "utf8"), changed);
  await assert.rejects(lstat(receiptPath), { code: "ENOENT" });
  assert.deepEqual(await readFile(intentPath), intent);
  assert.deepEqual(await readFile(f.selector), selector);
  assert.equal((await lstat(f.selector)).ino, selected.ino);

  await writeFile(f.source, definition);
  await utimes(f.source, sourceTime, sourceTime);
  const recovered = await runCli(...args);
  assert.equal(recovered.exitCode, 0, recovered.stdout + recovered.stderr);
  assert.equal(JSON.parse(recovered.stdout).outcome, "already-selected");
  assert.deepEqual(await readFile(f.selector), selector);
  const current = await lstat(f.selector);
  assert.equal(current.dev, selected.dev);
  assert.equal(current.ino, selected.ino);
  assert.equal(current.nlink, 1);
  assert.deepEqual(await readFile(intentPath), intent);

  const receipt = JSON.parse(await readFile(receiptPath, "utf8"));
  assert.equal(receipt.planSha256, report.planSha256);
  assert.equal(receipt.before.authority, "legacy");
  assert.equal(receipt.after.authority, "selected");
  assert.equal(receipt.after.selectorSha256, report.selectorSha256);
  assert.deepEqual(receipt.after.sources, receipt.before.sources);
  assert.equal(await readFile(f.source, "utf8"), definition);
});
test("activation shares the Task writer canonical Module owner", async (t) => {
  const f = await fixture(t);
  const { report } = await f.stage();
  const held = await withJournalMutationOwner(
    {
      stateRoot: f.state,
      journalPath: join(
        f.state,
        "module-record-owners",
        `${hash(f.module)}.json`,
      ),
    },
    async () => {
      const result = await runCli(...f.applyArgs(report.planSha256));
      assert.equal(result.exitCode, 2, result.stdout);
      assert.match(result.stdout, /Another invocation owns/u);
      await assert.rejects(lstat(f.selector));
    },
  );
  assert.equal(held.kind, "owned");
});

test("interrupted first selector publication retains ownership and resumes exact readback", async (t) => {
  const f = await fixture(t);
  const { report } = await f.stage();
  const env = await f.hook(
    `const link=fs.link; fs.link=async(a,b)=>{ await link(a,b); if (b===${JSON.stringify(f.selector)}) process.kill(process.pid,"SIGKILL"); };`,
  );
  const interrupted = await runCliWithEnvironment(
    env,
    ...f.applyArgs(report.planSha256),
  );
  assert.equal(interrupted.exitCode, -1);
  const inode = (await lstat(f.selector)).ino;
  assert.equal((await lstat(f.selector)).nlink, 2);
  const resumed = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(resumed.exitCode, 0, resumed.stdout);
  assert.equal((await lstat(f.selector)).ino, inode);
  assert.equal((await lstat(f.selector)).nlink, 1);
});

test("all four staged controls retain task identity and Source Map declaration order", async (t) => {
  const f = await fixture(t);
  const controls = {
    "30 Task Register.yaml":
      "list_id: fixture-list\ntasks:\n  - task_id: fixture-task\n    title: Existing task\n    status: completed\n",
    "40 Source Map.yaml":
      "# source comment\nunits:\n  10: {topics: [Ten], lectures: [], textbook: [], tutorials: []}\n  2: {topics: [Two], lectures: [], textbook: [], tutorials: []}\n",
    "50 Textbook Register.yaml": "extractions: []\n",
  };
  for (const [name, bytes] of Object.entries(controls))
    await writeFile(join(f.admin, name), bytes);
  const { report, directory } = await f.stage();
  const applied = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(applied.exitCode, 0, applied.stdout);
  const read = await runCli(
    "migration",
    "read-records",
    "--root",
    f.module,
    "--json",
  );
  assert.equal(read.exitCode, 0, read.stdout);
  assert.deepEqual(JSON.parse(read.stdout).sourceMapUnitOrder, ["10", "2"]);
  const task = JSON.parse(
    await readFile(join(directory, "task-register.json"), "utf8"),
  );
  assert.deepEqual(task.record, {
    list_id: "fixture-list",
    tasks: [
      { task_id: "fixture-task", title: "Existing task", status: "completed" },
    ],
  });
  for (const [name, bytes] of Object.entries(controls))
    assert.equal(await readFile(join(f.admin, name), "utf8"), bytes);
});
test("preexisting exact immutable name is refused before claiming an apply intent", async (t) => {
  const f = await fixture(t);
  const { report, directory } = await f.stage();
  const bytes = await readFile(join(directory, "definition.json"));
  const parent = join(f.module, ".academic-os/module-records/definition");
  await mkdir(parent, { recursive: true });
  const path = join(parent, `${hash(bytes)}.json`);
  await writeFile(path, bytes);
  const inode = (await lstat(path)).ino;
  const refused = await runCli(...f.applyArgs(report.planSha256));
  assert.equal(refused.exitCode, 2, refused.stdout);
  assert.match(
    refused.stdout,
    /already exists outside this activation intent/u,
  );
  assert.equal((await lstat(path)).ino, inode);
  await assert.rejects(lstat(f.selector));
  await assert.rejects(lstat(join(directory, "apply-intent.json")));
});

test("first selector follows successful syncs of every newly installed record directory parent", async (t) => {
  const f = await fixture(t);
  const { report } = await f.stage();
  const required = [
    f.module,
    join(f.module, ".academic-os"),
    join(f.module, ".academic-os/module-records"),
    join(f.module, ".academic-os/module-records/definition"),
  ];
  const env = await f.hook(
    `const synced=new Set(); const open=fs.open; fs.open=async(path,...options)=>{ const handle=await open(path,...options);const sync=handle.sync.bind(handle);handle.sync=async()=>{const result=await sync();synced.add(path);return result;};return handle;}; const link=fs.link;fs.link=async(a,b)=>{if(b===${JSON.stringify(f.selector)} && !${JSON.stringify(required)}.every(path=>synced.has(path)))throw new Error("Record directory parent was not synced before selection");return link(a,b);};`,
  );
  const applied = await runCliWithEnvironment(
    env,
    ...f.applyArgs(report.planSha256),
  );
  assert.equal(applied.exitCode, 0, applied.stdout);
});
