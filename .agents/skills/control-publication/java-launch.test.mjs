import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { generatedContract9Cases, nativeModelCases } from "./native-models.mjs";

const directory = dirname(fileURLToPath(import.meta.url));

test("control publication pins Java temp and disables PerfData without TMPDIR", async () => {
  const parent = await mkdtemp(join(tmpdir(), "publication-java-launch-"));
  const java = join(parent, "java.mjs");
  await writeFile(
    java,
    `#!/usr/bin/env node
import { readFileSync } from "node:fs";
if (process.argv.at(-1) === "-version") {
  console.log('openjdk version "21.0.0"');
} else {
  const config = readFileSync(process.argv[process.argv.indexOf("-config") + 1], "utf8");
  if (config.includes('Broken = "none"') || config.includes('Fault = "normal"')) {
    console.log("Model checking completed. No error has been found");
  } else {
    const [, kind, name] = config.match(/^(INVARIANTS|PROPERTY) (\\S+)/mu);
    const property = config.includes('Fault = "wrong-head"') ? "SelectorMatchesBundle" : name;
    const label = kind === "INVARIANTS" ? "Invariant" : "Action property";
    console.log(label + " " + property + " is violated");
    process.exitCode = 2;
  }
}
`,
    { mode: 0o700 },
  );
  const env = {
    ...process.env,
    JAVA: java,
    PATH: [dirname(process.execPath), process.env.PATH ?? ""].join(delimiter),
    TLA2TOOLS_JAR: join(directory, "../seed-ownership/vendor/tla2tools.jar"),
  };
  delete env.TMPDIR;
  const runnerArgs = [
    join(directory, "run.mjs"),
    "--model-only",
    "--evidence-parent",
    parent,
  ];
  const candidate = process.env.AOS_PUBLICATION_CANDIDATE_REVISION;
  if (candidate !== undefined)
    runnerArgs.push("--candidate-revision", candidate);
  const run = spawnSync(process.execPath, runnerArgs, {
    encoding: "utf8",
    env,
    timeout: 20000,
  });
  assert.equal(run.status, 1, run.error?.message ?? run.stderr);
  const path = run.stdout.match(/^Result (.+)$/mu)?.[1];
  assert.ok(path, run.stdout + run.stderr);
  process.stdout.write(`Java argument evidence ${path}\n`);
  const result = JSON.parse(await readFile(path, "utf8"));
  assert.equal(result.outcome, "model-only", result.error);
  assert.equal(result.models.length, 10);
  assert.deepEqual(
    result.nativeModels.map(({ name }) => name),
    nativeModelCases.map(({ name }) => name),
  );
  assert.deepEqual(
    result.generatedContract9Models.map(({ name }) => name),
    generatedContract9Cases.map(({ name }) => name),
  );
  const launches = result.commands.filter(
    ({ executable }) => executable === java,
  );
  assert.equal(
    launches.length,
    1 +
      result.models.length +
      nativeModelCases.length +
      generatedContract9Cases.length,
  );
  for (const { args, stdout } of launches) {
    assert.deepEqual(
      args.slice(0, 2),
      [`-Djava.io.tmpdir=${result.evidence}`, "-XX:-UsePerfData"],
      stdout,
    );
  }
});
