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

const testArgs = [
  "--test",
  "--test-name-pattern",
  "retain the preimage before sending|preimage capture fails|wait for delayed preimage publication",
  fixture,
];
const scratch = join(out, "compiled");
const sourcePath = "src/tasks/task-execution";
const source = await readFile(join(root, `${sourcePath}.ts`), "utf8");
const captureStart = source.indexOf(
  "    try {\n      recoverySnapshotId = await operationRecoveryId",
);
const captureEnd = source.indexOf(
  '\n  } catch {\n    return result(plan, "conflict", null, "preflight-unavailable");',
  captureStart,
);
assert(
  captureStart >= 0 && captureEnd > captureStart,
  "expected execution preimage boundary",
);
const capture = source.slice(captureStart, captureEnd);
try {
  const positive = run("positive", process.execPath, testArgs);
  assert.equal(positive.status, 0, positive.stdout + positive.stderr);
  await cp(join(root, "dist"), join(scratch, "dist"), { recursive: true });
  await symlink(join(root, "node_modules"), join(scratch, "node_modules"));
  await writeFile(join(scratch, "package.json"), '{"type":"module"}\n');

  const send = "    const taskId = await send(input, nativeDate);";
  const recovery = "  let recoverySnapshotId: string | undefined;";
  assert.equal(source.split(send).length, 2);
  assert.equal(source.split(recovery).length, 2);
  const delayedCapture = source
    .replace(
      recovery,
      `${recovery}\n  let captureAfterSend: (() => Promise<unknown>) | undefined;`,
    )
    .replace(
      capture,
      `    captureAfterSend = async () => {\n${capture}\n    };`,
    )
    .replace(
      send,
      [
        "    const taskId = await (async () => {",
        "      try {",
        "        return await send(input, nativeDate);",
        "      } finally {",
        "        await captureAfterSend?.();",
        "      }",
        "    })();",
      ].join("\n"),
    );
  const changed = join(scratch, `dist/${sourcePath}.js`);
  for (const [name, input, testName, diagnostic] of [
    [
      "missingPreimage",
      source.replace(capture, ""),
      "configured direct Task writes fail closed when preimage capture fails",
      /capture failure must send no provider write/u,
    ],
    [
      "latePreimage",
      delayedCapture,
      "configured direct Task writes wait for delayed preimage publication",
      /provider send preceded delayed preimage publication/u,
    ],
  ]) {
    const mutant = await transform(input, {
      loader: "ts",
      format: "esm",
      target: "esnext",
    });
    await writeFile(changed, mutant.code);
    const broken = run(
      name,
      process.execPath,
      ["--test", "--test-name-pattern", testName, fixture],
      scratch,
    );
    assert.equal(broken.status, 1, broken.stdout + broken.stderr);
    assert.match(broken.stdout + broken.stderr, diagnostic);
  }
  await cp(join(root, `dist/${sourcePath}.js`), changed);
  const restored = run("restored", process.execPath, testArgs, scratch);
  assert.equal(restored.status, 0, restored.stdout + restored.stderr);
} finally {
  await rm(scratch, { recursive: true, force: true });
  await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ out }));
}
