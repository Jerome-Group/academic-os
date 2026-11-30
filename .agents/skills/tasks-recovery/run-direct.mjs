import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { transform } from "esbuild";

const root = process.cwd();
const skill = join(root, ".agents/skills/tasks-recovery");
const temp = process.env.TMPDIR;
assert(temp && process.env.SQLITE_TMPDIR, "set owned external temporary roots");
const out = await mkdtemp(join(temp, "direct-task-recovery-proof-"));
const bindings = JSON.parse(
  await readFile(join(skill, "coverage.json"), "utf8"),
);
const digest = (value) => createHash("sha256").update(value).digest("hex");
for (const [file, hash] of Object.entries(bindings.sourceHashes))
  assert.equal(
    digest(await readFile(join(root, file))),
    hash,
    `covered source drift: ${file}`,
  );

const fixture = "dist/test/operations/configured-direct-task-recovery.test.js";
const results = {
  base: bindings.directSyncRevision,
  sourceHashes: bindings.sourceHashes,
};
function run(name, executable, args, cwd = root) {
  const { error, status, signal, stdout, stderr } = spawnSync(
    executable,
    args,
    {
      cwd,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  if (error) throw error;
  results[name] = { status, signal, stdout, stderr };
  return results[name];
}

const testArgs = ["--test", fixture];
const scratch = join(out, "compiled");
const sourcePath = "src/tasks/apply-task-operation";
const source = await readFile(join(root, `${sourcePath}.ts`), "utf8");
const capture = "await captureBeforeDirectWrite(";
try {
  const positive = run("positive", process.execPath, testArgs);
  assert.equal(positive.status, 0, positive.stdout + positive.stderr);
  assert.equal(
    source.split(capture).length,
    2,
    "expected exactly one direct backup call",
  );
  await cp(join(root, "dist"), join(scratch, "dist"), { recursive: true });
  await symlink(join(root, "node_modules"), join(scratch, "node_modules"));
  await writeFile(join(scratch, "package.json"), '{"type":"module"}\n');
  const mutant = await transform(source.replace(capture, "void ("), {
    loader: "ts",
    format: "esm",
    target: "esnext",
  });
  const changed = join(scratch, `dist/${sourcePath}.js`);
  await writeFile(changed, mutant.code);
  const broken = run("mutation", process.execPath, testArgs, scratch);
  assert.equal(broken.status, 1, broken.stdout + broken.stderr);
  assert.match(
    broken.stdout + broken.stderr,
    /capture failure must send no provider write/u,
  );
  await cp(join(root, `dist/${sourcePath}.js`), changed);
  const restored = run("restored", process.execPath, testArgs, scratch);
  assert.equal(restored.status, 0, restored.stdout + restored.stderr);

  const jar =
    process.env.TLA2TOOLS_JAR ??
    join(root, ".agents/skills/seed-ownership/vendor/tla2tools.jar");
  assert.equal(
    digest(await readFile(jar)),
    bindings.tlcSha256,
    "pinned TLC bytes changed",
  );
  await cp(join(skill, "DirectRecovery.tla"), join(out, "DirectRecovery.tla"));
  const cfg = await readFile(join(skill, "DirectRecovery.cfg"), "utf8");
  await writeFile(join(out, "DirectRecovery.cfg"), cfg);
  await writeFile(
    join(out, "Broken.cfg"),
    cfg.replace("PermitMissingBackup = FALSE", "PermitMissingBackup = TRUE"),
  );
  for (const [name, config, expected] of [
    ["model", "DirectRecovery.cfg", 0],
    ["modelMutation", "Broken.cfg", 12],
  ]) {
    const proof = run(
      name,
      process.env.JAVA ?? "java",
      [
        `-Djava.io.tmpdir=${temp}`,
        "-XX:-UsePerfData",
        "-cp",
        jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-config",
        config,
        "DirectRecovery.tla",
      ],
      out,
    );
    assert.equal(proof.status, expected, proof.stdout + proof.stderr);
  }
  assert.match(
    results.modelMutation.stdout,
    /Invariant SendRequiresBackup is violated/u,
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
  await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ out }));
}
