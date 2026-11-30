import assert from "node:assert/strict";
import {
  cp,
  rename,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { withModuleRecordOwner } from "../../src/mounted/module-record-owner.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";
import { sha256 } from "../../src/controls/canonical-json.js";
import { line } from "../../src/migration/record-activation-plan.js";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "yaml-retirement-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const drive = join(root, "drive"),
    state = join(root, "state"),
    module = join(drive, "Modules/Y1S1/AB1234"),
    admin = join(module, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const sources = [
    [
      "10 Module Definition.yaml",
      "# owner annotation\nschema_version: 2\ncontract_version: 3\nmodule: {code: AB1234, title: Fixture}\noffering: {academic_year: 2025-2026, semester: 1, status: past}\n",
    ],
    ["30 Task Register.yaml", "list_id: fixture-list\ntasks: []\n"],
    ["40 Source Map.yaml", "units: {}\n"],
    ["50 Textbook Register.yaml", "extractions: []\n"],
  ] as const;
  for (const [name, bytes] of sources)
    await writeFile(join(admin, name), bytes);
  const config = join(root, "config.json");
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
  const target = [
    "--config",
    config,
    "--semester",
    "Y1S1",
    "--module",
    "AB1234",
    "--json",
  ];
  const activated = await runCli("migration", "stage-records", ...target);
  assert.equal(activated.exitCode, 0, activated.stdout + activated.stderr);
  const applied = await runCli(
    "migration",
    "apply-records",
    ...target,
    "--plan-sha256",
    JSON.parse(activated.stdout).planSha256,
  );
  assert.equal(applied.exitCode, 0, applied.stdout + applied.stderr);
  const backup = await mkdtemp(
    join(
      process.env.AOS_YAML_BACKUP_TEST_ROOT ?? tmpdir(),
      "yaml-independent-backup-",
    ),
  );
  t.after(() => rm(backup, { recursive: true, force: true }));
  const args = [
    "module",
    "records",
    "retire-yaml",
    ...target,
    "--backup-root",
    backup,
  ];
  return {
    root,
    drive,
    state,
    module,
    admin,
    sources,
    backup,
    args,
    selector: join(admin, "01 Module Records.json"),
  };
}
async function independent(
  t: TestContext,
  f: Awaited<ReturnType<typeof fixture>>,
) {
  if ((await lstat(f.module)).dev === (await lstat(f.backup)).dev) {
    t.skip("Set AOS_YAML_BACKUP_TEST_ROOT to a different fixture filesystem.");
    return false;
  }
  return true;
}
async function stage(f: Awaited<ReturnType<typeof fixture>>) {
  const result = await runCli(...f.args, "--stage");
  assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}
test("retirement preserves every YAML byte in independent backup and mounted recovery, including historical Task lineage", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const selector = JSON.parse(await readFile(f.selector, "utf8"));
  const fresh = line({
    kind: "task-register",
    record: {
      list_id: "fixture-list",
      tasks: [{ task_id: "new", title: "Fresh provider", status: "open" }],
    },
    schemaVersion: 1,
  });
  const digest = sha256(fresh);
  await writeFile(
    join(f.module, `.academic-os/module-records/task-register/${digest}.json`),
    fresh,
  );
  selector.records["task-register"] = digest;
  await writeFile(f.selector, line(selector));
  const before = await readFile(f.selector);
  const plan = await stage(f);
  assert.equal((await stage(f)).planSha256, plan.planSha256);
  const args = [...f.args, "--apply", "--plan-sha256", plan.planSha256];
  const applied = await runCli(...args);
  assert.equal(applied.exitCode, 0, applied.stdout + applied.stderr);
  const report = JSON.parse(applied.stdout);
  for (const [name, bytes] of f.sources) {
    await assert.rejects(lstat(join(f.admin, name)), { code: "ENOENT" });
    const role = name.startsWith("10")
      ? "definition"
      : name.startsWith("30")
        ? "task-register"
        : name.startsWith("40")
          ? "source-map"
          : "textbook-register";
    assert.equal(
      await readFile(join(report.backupDirectory, `${role}.yaml`), "utf8"),
      bytes,
    );
    assert.equal(
      await readFile(join(report.captureRoot, role, "original.bytes"), "utf8"),
      bytes,
    );
  }
  assert.deepEqual(await readFile(f.selector), before);
  const repeated = await runCli(...args);
  assert.equal(repeated.exitCode, 0, repeated.stdout + repeated.stderr);

  const mountedRecoveries = dirname(report.captureRoot);
  const capturesBefore = await readdir(mountedRecoveries);
  const backupsBefore = await readdir(f.backup);
  const emptyPlan = await stage(f);
  assert.ok(
    emptyPlan.roles.every(
      (role: { sha256: string | null }) => role.sha256 === null,
    ),
  );
  const emptyArgs = [
    ...f.args,
    "--apply",
    "--plan-sha256",
    emptyPlan.planSha256,
  ];
  const current = await runCli(...emptyArgs);
  assert.equal(current.exitCode, 0, current.stdout + current.stderr);
  assert.deepEqual(await readdir(mountedRecoveries), capturesBefore);
  assert.deepEqual(await readdir(f.backup), backupsBefore);
  assert.deepEqual(await readFile(f.selector), before);
  assert.deepEqual(JSON.parse(current.stdout), {
    schemaVersion: 1,
    outcome: "current",
    planSha256: emptyPlan.planSha256,
    selectorSha256: emptyPlan.selectorSha256,
  });
  const [name, original] = f.sources[0];
  const arrived = join(f.admin, name);
  await writeFile(arrived, original);
  const refused = await runCli(...emptyArgs);
  assert.equal(refused.exitCode, 2, refused.stdout + refused.stderr);
  assert.match(refused.stdout, /YAML changed after staging/u);
  assert.equal(await readFile(arrived, "utf8"), original);
  assert.deepEqual(await readdir(mountedRecoveries), capturesBefore);
  assert.deepEqual(await readdir(f.backup), backupsBefore);
});
test("refuses an unproven YAML role before staging or retirement", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  await writeFile(
    join(f.admin, "30 Task Register.yaml"),
    "list_id: unrelated\ntasks: []\n",
  );
  const result = await runCli(...f.args, "--stage");
  assert.equal(result.exitCode, 2, result.stdout);
  assert.match(result.stdout, /task-register/u);
  for (const [name] of f.sources)
    assert.ok((await lstat(join(f.admin, name))).isFile());
});
test("refuses changed YAML or selector and corrupt backup without removing originals", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const plan = await stage(f);
  const path = join(f.admin, f.sources[0][0]);
  await writeFile(path, `${f.sources[0][1]}# late edit\n`);
  const args = [...f.args, "--apply", "--plan-sha256", plan.planSha256];
  const changed = await runCli(...args);
  assert.equal(changed.exitCode, 2, changed.stdout);
  assert.match(changed.stdout, /changed after staging/u);
  const g = await fixture(t);
  if (!(await independent(t, g))) return;
  const p = await stage(g);
  await mkdir(join(g.backup, p.planSha256));
  await writeFile(join(g.backup, p.planSha256, "definition.yaml"), "corrupt");
  const refused = await runCli(
    ...g.args,
    "--apply",
    "--plan-sha256",
    p.planSha256,
  );
  assert.equal(refused.exitCode, 2, refused.stdout);
  for (const [name] of g.sources)
    assert.ok((await lstat(join(g.admin, name))).isFile());
});
test("resumes an interrupted mounted retirement from exact independent originals", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const plan = await stage(f);
  const hook = join(f.root, "interrupt.mjs");
  await writeFile(
    hook,
    `import cp from 'node:child_process';import {syncBuiltinESMExports}from'node:module';const spawn=cp.spawn;cp.spawn=(file,...args)=>{const child=spawn(file,...args);if(String(file).endsWith('/yaml-move'))child.once('close',code=>{if(code===0)process.exit(73);});return child;};syncBuiltinESMExports();`,
  );
  const args = [...f.args, "--apply", "--plan-sha256", plan.planSha256];
  const stopped = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    ...args,
  );
  assert.equal(stopped.exitCode, 73, stopped.stdout + stopped.stderr);
  const resumed = await runCli(...args);
  assert.equal(resumed.exitCode, 0, resumed.stdout + resumed.stderr);
  for (const [name] of f.sources)
    await assert.rejects(lstat(join(f.admin, name)), { code: "ENOENT" });
});
test("refuses backup on the Module filesystem", async (t) => {
  const f = await fixture(t);
  const same = join(f.root, "same-filesystem");
  await mkdir(same);
  const args = f.args.slice(0, -1).concat(same, "--stage");
  const result = await runCli(...args);
  assert.equal(result.exitCode, 2, result.stdout);
  assert.match(result.stdout, /independent filesystem/u);
});

test("rejects changed selector before any retirement", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const p = await stage(f);
  const selector = JSON.parse(await readFile(f.selector, "utf8"));
  const fresh = line({
    kind: "task-register",
    record: {
      list_id: "fixture-list",
      tasks: [{ task_id: "later", title: "Later", status: "open" }],
    },
    schemaVersion: 1,
  });
  const digest = sha256(fresh);
  await writeFile(
    join(f.module, `.academic-os/module-records/task-register/${digest}.json`),
    fresh,
  );
  selector.records["task-register"] = digest;
  await writeFile(f.selector, line(selector));
  const result = await runCli(
    ...f.args,
    "--apply",
    "--plan-sha256",
    p.planSha256,
  );
  assert.equal(result.exitCode, 2, result.stdout);
  assert.match(result.stdout, /changed target or selector/u);
  for (const [name] of f.sources)
    assert.ok((await lstat(join(f.admin, name))).isFile());
});

test("a last-moment source edit is captured for recovery and cannot report retirement success", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const p = await stage(f);
  const hook = join(f.root, "race.mjs");
  await writeFile(
    hook,
    `import cp from 'node:child_process';import{appendFileSync}from'node:fs';import{syncBuiltinESMExports}from'node:module';const spawn=cp.spawn;cp.spawn=(file,...args)=>{if(String(file).endsWith('/yaml-move')&&args[0][0]==='10 Module Definition.yaml')appendFileSync(${JSON.stringify(join(f.admin, "10 Module Definition.yaml"))},'# concurrent owner edit\\n');return spawn(file,...args);};syncBuiltinESMExports();`,
  );
  const result = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    ...f.args,
    "--apply",
    "--plan-sha256",
    p.planSha256,
  );
  assert.equal(result.exitCode, 2, result.stdout);
  assert.match(result.stdout, /Concurrent YAML change captured/u);
  assert.equal(
    await readFile(join(f.backup, p.planSha256, "definition.yaml"), "utf8"),
    f.sources[0][1],
  );
  assert.equal(
    await readFile(
      join(
        f.module,
        ".academic-os/retired-yaml",
        p.planSha256,
        "definition/original.bytes",
      ),
      "utf8",
    ),
    `${f.sources[0][1]}# concurrent owner edit\n`,
  );
  assert.ok((await lstat(join(f.admin, "30 Task Register.yaml"))).isFile());
});

test("exclusive native retirement preserves an arriving recovery target and live YAML", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const p = await stage(f);
  const hook = join(f.root, "arrival.mjs");
  const destination = join(
    f.module,
    ".academic-os/retired-yaml",
    p.planSha256,
    "definition/original.bytes",
  );
  await writeFile(
    hook,
    `import cp from 'node:child_process';import{writeFileSync}from'node:fs';import{syncBuiltinESMExports}from'node:module';const spawn=cp.spawn;cp.spawn=(file,...args)=>{if(String(file).endsWith('/yaml-move')&&args[0][0]==='10 Module Definition.yaml')writeFileSync(${JSON.stringify(destination)},'arriving target');return spawn(file,...args);};syncBuiltinESMExports();`,
  );
  const result = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    ...f.args,
    "--apply",
    "--plan-sha256",
    p.planSha256,
  );
  assert.equal(result.exitCode, 2, result.stdout);
  assert.match(result.stdout, /Exclusive YAML move/u);
  assert.equal(await readFile(destination, "utf8"), "arriving target");
  assert.equal(
    await readFile(join(f.admin, "10 Module Definition.yaml"), "utf8"),
    f.sources[0][1],
  );
});

test("refuses a replacement Module directory and shared-owner competition", async (t) => {
  const f = await fixture(t);
  if (!(await independent(t, f))) return;
  const p = await stage(f);
  const args = [...f.args, "--apply", "--plan-sha256", p.planSha256];
  await withModuleRecordOwner(
    { moduleRoot: f.module, stateRoot: f.state },
    async () => {
      const busy = await runCli(...args);
      assert.equal(busy.exitCode, 2, busy.stdout);
      assert.match(busy.stdout, /Another invocation owns/u);
    },
  );
  const moved = join(f.root, "moved-module");
  await rename(f.module, moved);
  await cp(moved, f.module, { recursive: true });
  const replaced = await runCli(...args);
  assert.equal(replaced.exitCode, 2, replaced.stdout);
  assert.match(replaced.stdout, /Module root changed/u);
  for (const [name] of f.sources)
    assert.ok((await lstat(join(f.admin, name))).isFile());
});
