import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";

const root = process.cwd(),
  skill = join(root, ".agents/skills/tasks-recovery");
assert(
  process.env.TMPDIR && process.env.SQLITE_TMPDIR,
  "set owned external temporary roots",
);
const out = await mkdtemp(join(process.env.TMPDIR, "tasks-recovery-proof-"));
const bindings = JSON.parse(
  await readFile(join(skill, "coverage.json"), "utf8"),
);
for (const [file, hash] of Object.entries(bindings.sourceHashes))
  assert.equal(
    createHash("sha256")
      .update(await readFile(join(root, file)))
      .digest("hex"),
    hash,
    `covered source drift: ${file}`,
  );
function run(command, args) {
  const r = spawnSync(command, args, {
    cwd: out,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
const entry = `export {createFileTaskOperationJournal} from ${JSON.stringify(join(root, "src/tasks/task-operation-journal-file.ts"))}; export {taskExecutionPlanDigest} from ${JSON.stringify(join(root, "src/tasks/task-execution-plan.ts"))};`;
await writeFile(
  join(out, "probe.mjs"),
  await readFile(join(skill, "probe.mjs")),
);
async function compile(mutant) {
  await build({
    stdin: {
      contents: entry,
      resolveDir: root,
      sourcefile: "journal-probe.ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: join(out, "product.mjs"),
    plugins: mutant
      ? [
          {
            name: "remove-identity-guard",
            setup(b) {
              b.onLoad(
                { filter: /task-operation-journal-file\.ts$/ },
                async (a) => {
                  const source = await readFile(a.path, "utf8");
                  const from =
                    mutant === "task-id"
                      ? "    (previous.taskId !== null && previous.taskId !== next.taskId) ||\n"
                      : "    previous.planDigest !== next.planDigest ||\n";
                  assert.equal(source.split(from).length, 2);
                  return {
                    contents: source.replace(from, ""),
                    loader: "ts",
                  };
                },
              );
            },
          },
        ]
      : [],
  });
}
const results = {
  base: bindings.syncRevision,
  sourceHashes: bindings.sourceHashes,
};
await compile(false);
results.positive = run(process.execPath, [join(out, "probe.mjs")]);
assert.equal(results.positive.status, 0, JSON.stringify(results.positive));
results.mutations = {};
for (const mutant of ["task-id", "plan-digest"]) {
  await compile(mutant);
  const result = run(process.execPath, [join(out, "probe.mjs")]);
  results.mutations[mutant] = result;
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /exact journal identity mutation must be rejected/,
  );
}
await compile(false);
results.restored = run(process.execPath, [join(out, "probe.mjs")]);
assert.equal(results.restored.status, 0);
await rm(join(out, "product.mjs"));
await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2));
console.log(
  JSON.stringify({
    out,
    positive: results.positive,
    mutationsDetected: Object.keys(results.mutations),
    restored: results.restored,
  }),
);
