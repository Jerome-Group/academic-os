import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  preparePinnedTlc,
  tlcJavaEnvironment,
} from "../seed-ownership/tlc-toolchain.mjs";

const skill = dirname(fileURLToPath(import.meta.url));
const root = resolve(skill, "../../..");
const evidence = await mkdtemp(join(tmpdir(), "repair-admission-"));
const model = join(evidence, "model");
await cp(skill, model, { recursive: true });
const coverage = JSON.parse(
  await readFile(join(skill, "coverage.json"), "utf8"),
);
for (const [file, expected] of Object.entries(coverage.sourceHashes)) {
  const actual = createHash("sha256")
    .update(await readFile(join(root, file)))
    .digest("hex");
  assert.equal(
    actual,
    expected,
    `repair admission source binding changed: ${file}`,
  );
}
const tlc = await preparePinnedTlc({
  evidence,
  overrideJar: process.env.TLA2TOOLS_JAR,
});
const java = process.env.JAVA ?? "java";
const environment = tlcJavaEnvironment(evidence);
const javaArgs = [
  `-Djava.io.tmpdir=${evidence}`,
  "-XX:-UsePerfData",
  "-XX:+UseParallelGC",
  "-Xmx256m",
];
const version = spawnSync(java, [...javaArgs, "-version"], {
  env: environment,
  encoding: "utf8",
  timeout: 10000,
});
assert.equal(version.status, 0);
assert.match(
  version.stderr + version.stdout,
  /version "21\./u,
  "Java 21 required",
);
const models = [];
for (const [name, config, spec, broken] of [
  ["normal", "normal.cfg", "RepositoryRepairAdmission.tla"],
  [
    "detached-repair",
    "detached-repair.cfg",
    "RepositoryRepairAdmission.tla",
    "DetachedBaselineNeverRepairs",
  ],
  [
    "interrupted-repair",
    "interrupted-repair.cfg",
    "RepositoryRepairAdmission.tla",
    "InterruptedBaselineNeverRepairs",
  ],
  ["restored", "normal.cfg", "RepositoryRepairAdmission.tla"],
  ["tracking", "tracking.cfg", "DedicatedCheckout.tla"],
  [
    "tracking-ignore-authority",
    "tracking-ignore-authority.cfg",
    "DedicatedCheckout.tla",
    "AdvanceRequiresDedicatedFreshMain",
  ],
  ["tracking-restored", "tracking.cfg", "DedicatedCheckout.tla"],
  ["protected-merge", "protected-merge.cfg", "ProtectedMergeAdmission.tla"],
  [
    "protected-merge-ignore-rules",
    "protected-merge-ignore-rules.cfg",
    "ProtectedMergeAdmission.tla",
    "MergeRequiresObservedPolicy",
  ],
  [
    "protected-merge-ignore-checks",
    "protected-merge-ignore-checks.cfg",
    "ProtectedMergeAdmission.tla",
    "MergeRequiresRequiredChecks",
  ],
  [
    "protected-merge-ignore-proof",
    "protected-merge-ignore-proof.cfg",
    "ProtectedMergeAdmission.tla",
    "MergeRequiresLocalProof",
  ],
  [
    "protected-merge-restored",
    "protected-merge.cfg",
    "ProtectedMergeAdmission.tla",
  ],
]) {
  const states = join(evidence, `${name}-states`);
  await mkdir(states);
  const result = spawnSync(
    java,
    [
      ...javaArgs,
      "-cp",
      tlc.jar,
      "tlc2.TLC",
      "-workers",
      "1",
      "-metadir",
      states,
      "-config",
      config,
      spec,
    ],
    {
      cwd: model,
      env: environment,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    },
  );
  const output = result.stdout + result.stderr;
  await writeFile(join(evidence, `${name}.log`), output);
  assert.ok(output.includes(tlc.identity.banner), "pinned TLC banner");
  if (broken) {
    assert.notEqual(result.status, 0);
    assert.ok(output.includes(`Invariant ${broken} is violated`), output);
  } else {
    assert.equal(result.status, 0, output);
    assert.match(output, /Model checking completed. No error has been found/u);
  }
  models.push({
    name,
    code: result.status,
    expectedCounterexample: broken !== undefined,
  });
}
const result = {
  outcome: "passed",
  evidence,
  sourceHashes: coverage.sourceHashes,
  toolchain: tlc,
  models,
};
await writeFile(
  join(evidence, "results.json"),
  JSON.stringify(result, null, 2),
);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
