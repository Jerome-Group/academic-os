import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { withModuleRecordOwner } from "../../src/mounted/module-record-owner.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const hash = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "workspace-completion-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const drive = join(root, "Drive"),
    module = join(drive, "Modules/Y1S1/AB1234"),
    state = join(root, "state"),
    config = join(root, "config.json");
  await mkdir(join(module, "00 Module Admin"), { recursive: true });
  await mkdir(state, { mode: 0o700 });
  await writeFile(
    join(module, "00 Module Admin/10 Module Definition.yaml"),
    "# owner annotation\nschema_version: 2\ncontract_version: 3\nmodule:\n  code: AB1234\n  title: Fixture\noffering:\n  academic_year: 2025-2026\n  semester: 1\n  status: past\n",
  );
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
  const staged = await runCli("migration", "stage-records", ...args);
  assert.equal(staged.exitCode, 0, staged.stderr);
  const activated = await runCli(
    "migration",
    "apply-records",
    ...args,
    "--plan-sha256",
    JSON.parse(staged.stdout).planSha256,
  );
  assert.equal(activated.exitCode, 0, activated.stderr);
  const stage = async () => {
    const result = await runCli("module", "workspace", "stage", ...args);
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    return JSON.parse(result.stdout);
  };
  const applyArgs = (digest: string) => [
    "module",
    "workspace",
    "apply",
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
  return { module, state, config, args, stage, applyArgs, hook };
}

test("compiled workspace completion preserves custom controls, staged hashes, selector and Definition; repeat keeps created identities", async (t) => {
  const f = await fixture(t);
  await mkdir(join(f.module, "70 Learning/templates"), { recursive: true });
  const custom = join(f.module, "70 Learning/templates/preamble.tex");
  await writeFile(custom, "% custom academic preferences\n");
  const before = await readFile(
    join(f.module, "00 Module Admin/01 Module Records.json"),
  );
  const definition = await readFile(
    join(f.module, "00 Module Admin/10 Module Definition.yaml"),
  );
  const plan = await f.stage();
  assert.deepEqual(await f.stage(), plan);
  assert.ok(plan.operations.length > 15);
  assert.ok(plan.preserved.includes("70 Learning/templates/preamble.tex"));
  assert.ok(
    !plan.operations.some(
      (x: { path: string }) => x.path === "70 Learning/templates/preamble.tex",
    ),
  );
  const directory = join(
    f.state,
    "module-workspace-completions",
    plan.planSha256,
  );
  assert.equal(
    hash(await readFile(join(directory, "plan.json"))),
    plan.planSha256,
  );
  const applied = await runCli(...f.applyArgs(plan.planSha256));
  assert.equal(applied.exitCode, 0, applied.stdout + applied.stderr);
  const created = join(f.module, "70 Learning/GLOSSARY.md"),
    inode = (await lstat(created)).ino;
  assert.match(await readFile(created, "utf8"), /Glossary/iu);
  assert.equal(
    await readFile(custom, "utf8"),
    "% custom academic preferences\n",
  );
  assert.deepEqual(
    await readFile(join(f.module, "00 Module Admin/01 Module Records.json")),
    before,
  );
  assert.deepEqual(
    await readFile(join(f.module, "00 Module Admin/10 Module Definition.yaml")),
    definition,
  );
  assert.equal((await runCli(...f.applyArgs(plan.planSha256))).exitCode, 0);
  assert.equal((await lstat(created)).ino, inode);
  assert.equal(
    JSON.parse(await readFile(join(directory, "receipt.json"), "utf8")).outcome,
    "completed",
  );
  assert.equal((await f.stage()).operations.length, 0);
});

test("workspace refuses occupied planned names, unsafe ancestry, changed selector and corrupted retained candidates before publication", async (t) => {
  const f = await fixture(t);
  await mkdir(join(f.module, "70 Learning"));
  const plan = await f.stage();
  await writeFile(join(f.module, "70 Learning/GLOSSARY.md"), "owner file");
  const refused = await runCli(...f.applyArgs(plan.planSha256));
  assert.notEqual(refused.exitCode, 0);
  assert.equal(
    await readFile(join(f.module, "70 Learning/GLOSSARY.md"), "utf8"),
    "owner file",
  );
  await assert.rejects(lstat(join(f.module, "70 Learning/10 Lectures")));
  await rm(join(f.module, "70 Learning/GLOSSARY.md"));
  const directory = join(
    f.state,
    "module-workspace-completions",
    plan.planSha256,
  );
  const saved = JSON.parse(
    await readFile(join(directory, "plan.json"), "utf8"),
  );
  const index = saved.entries.findIndex(
    (x: { kind: string; before: { kind: string } }) =>
      x.kind === "file" && x.before.kind === "absent",
  );
  await writeFile(join(directory, `${index}.candidate`), "damaged");
  assert.notEqual((await runCli(...f.applyArgs(plan.planSha256))).exitCode, 0);
  await assert.rejects(lstat(join(f.module, "70 Learning/10 Lectures")));
  await symlink(f.state, join(f.module, "70 Learning/templates"));
  assert.notEqual(
    (await runCli("module", "workspace", "stage", ...f.args)).exitCode,
    0,
  );
  await rm(join(f.module, "70 Learning/templates"));
  await writeFile(
    join(f.module, "00 Module Admin/01 Module Records.json"),
    "{}",
  );
  assert.notEqual((await runCli(...f.applyArgs(plan.planSha256))).exitCode, 0);
});

test("workspace shares Task/record ownership and resumes a file linked before its claim", async (t) => {
  const f = await fixture(t);
  const plan = await f.stage();
  await withModuleRecordOwner(
    { moduleRoot: f.module, stateRoot: f.state },
    async () => {
      assert.notEqual(
        (await runCli(...f.applyArgs(plan.planSha256))).exitCode,
        0,
      );
    },
  );
  const directory = join(
    f.state,
    "module-workspace-completions",
    plan.planSha256,
  );
  const environment = await f.hook(
    `const original = fs.link; fs.link = async (...args) => { const target = String(args[1]); if (target.endsWith("70 Learning/GLOSSARY.md")) { const directory = ${JSON.stringify(directory)}; const plan = JSON.parse(await fs.readFile(directory + "/plan.json", "utf8")); const index = plan.entries.findIndex(x => x.path === "70 Learning/GLOSSARY.md"); const intent = JSON.parse(await fs.readFile(directory + "/" + index + ".intent.json", "utf8")); if (intent.path !== "70 Learning/GLOSSARY.md") throw Error("missing exact entry intent"); await fs.readFile(directory + "/apply-intent.json"); } const result = await original(...args); if (target.endsWith("70 Learning/GLOSSARY.md")) process.exit(79); return result; };`,
  );
  const interrupted = await runCliWithEnvironment(
    environment,
    ...f.applyArgs(plan.planSha256),
  );
  assert.equal(
    interrupted.exitCode,
    79,
    interrupted.stdout + interrupted.stderr,
  );
  const created = join(f.module, "70 Learning/GLOSSARY.md"),
    inode = (await lstat(created)).ino;
  const resumed = await runCli(...f.applyArgs(plan.planSha256));
  assert.equal(resumed.exitCode, 0, resumed.stdout + resumed.stderr);
  assert.equal((await lstat(created)).ino, inode);
});

test("an interrupted unclaimed directory is preserved and refused", async (t) => {
  const f = await fixture(t),
    plan = await f.stage();
  const directory = join(
    f.state,
    "module-workspace-completions",
    plan.planSha256,
  );
  const environment = await f.hook(
    `const original = fs.mkdir; fs.mkdir = async (...args) => { const target = String(args[0]); if (target.endsWith("70 Learning")) { const directory = ${JSON.stringify(directory)}; const intent = JSON.parse(await fs.readFile(directory + "/0.intent.json", "utf8")); if (intent.path !== "70 Learning") throw Error("missing exact directory intent"); await fs.readFile(directory + "/apply-intent.json"); } const result = await original(...args); if (target.endsWith("70 Learning")) process.exit(78); return result; };`,
  );
  assert.equal(
    (await runCliWithEnvironment(environment, ...f.applyArgs(plan.planSha256)))
      .exitCode,
    78,
  );
  const inode = (await lstat(join(f.module, "70 Learning"))).ino;
  assert.notEqual((await runCli(...f.applyArgs(plan.planSha256))).exitCode, 0);
  assert.equal((await lstat(join(f.module, "70 Learning"))).ino, inode);
});
