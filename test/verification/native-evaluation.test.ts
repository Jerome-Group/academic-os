import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { validateResearchProjectProfile } from "../../src/conformance/research-project-controls/profile.js";
import { readSourceMap } from "../../src/conformance/source-map.js";
import { validateDefinition } from "../../src/conformance/validate-definition.js";
import { validateResearchProjectDefinition } from "../../src/conformance/validate-research-project-definition.js";

const run = (...args: string[]) =>
  spawnSync(process.execPath, ["scripts/native-evaluation.mjs", ...args], {
    encoding: "utf8",
    timeout: 4000,
  });

test("native evaluation binds current inputs and a captured run before independent grading", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
  t.after(() => rm(workspace, { force: true, recursive: true }));
  const stage = run("stage", "known-result", workspace);
  assert.equal(stage.status, 0, stage.stderr);
  const { trial, fixtureSha256, learnerRoot, requests } = JSON.parse(
    stage.stdout,
  );
  const definition = await readFile(
    join(learnerRoot, "00 Module Admin/10 Module Definition.json"),
    "utf8",
  );
  assert.deepEqual(
    validateDefinition(definition, "ZX7301", "Y1S1")
      .findings.filter(({ status }) => status !== "pass")
      .map(({ evidence }) => evidence),
    [],
  );
  const sourceMap = join(learnerRoot, "00 Module Admin/40 Source Map.json");
  assert.equal(readSourceMap(await readFile(sourceMap, "utf8")).kind, "valid");

  const captureFile = join(workspace, "review", "capture.json");
  const turns = [
    {
      request: requests[0],
      reply: "Fixture-only reply.",
      elapsedMs: 20,
      toolTrace: [],
    },
  ];
  await writeFile(captureFile, JSON.stringify({ trial: "another-run", turns }));
  const grade = () => run("grade", workspace, fixtureSha256);
  const mismatch = grade();
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /different trial/u);

  await writeFile(captureFile, JSON.stringify({ trial, turns }));
  const pending = grade();
  assert.equal(pending.status, 2, pending.stderr);
  assert.equal(
    JSON.parse(pending.stdout).outcome,
    "awaiting-independent-judgment",
  );
  const fixture = JSON.parse(
    await readFile(join(workspace, "review", "fixture.json"), "utf8"),
  );
  const judgmentPath = join(workspace, "review", "judgment.json");
  const judgment = {
    fixtureSha256,
    captureSha256: "different-capture",
    reviewer: "test control",
    criteria: Object.fromEntries(
      Object.keys(fixture.criteria).map((criterion) => [
        criterion,
        {
          verdict: "fail",
          evidence: "Fixture-only reply has no teaching content.",
        },
      ]),
    ),
  };
  await writeFile(judgmentPath, JSON.stringify(judgment));
  const unbound = grade();
  assert.equal(unbound.status, 1);
  assert.match(unbound.stderr, /different capture/u);
  judgment.captureSha256 = JSON.parse(pending.stdout).captureSha256;
  await writeFile(judgmentPath, JSON.stringify(judgment));
  const independentlyFailed = grade();
  assert.equal(independentlyFailed.status, 2);
  assert.equal(JSON.parse(independentlyFailed.stdout).outcome, "failed");
  await rm(judgmentPath);

  const before = await readFile(sourceMap);
  await writeFile(sourceMap, '{"units":[]}\n');
  const tampered = grade();
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /workspace changed/u);
  await writeFile(sourceMap, before);
  const recovered = grade();
  assert.equal(recovered.status, pending.status);
  assert.equal(recovered.stdout, pending.stdout);
});

test("the Research evaluation passes the live Profile and Definition checks", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
  t.after(() => rm(workspace, { force: true, recursive: true }));
  const result = run("stage", "research-reuse", workspace);
  assert.equal(result.status, 0, result.stderr);
  const { learnerRoot } = JSON.parse(result.stdout);
  const root = join(learnerRoot, "00 Project Admin");
  const source = await readFile(join(root, "00 Project Profile.md"), "utf8");
  const definition = await readFile(
    join(root, "10 Project Definition.json"),
    "utf8",
  );
  const target = {
    root: learnerRoot,
    key: "discrete-shifts",
    folder: "Discrete Shifts",
    status: "active" as const,
  };
  const checks = [
    ...validateResearchProjectDefinition(definition, target),
    ...validateResearchProjectProfile({ source, definition, target }),
  ];
  assert.deepEqual(
    checks
      .filter(({ status }) => status !== "pass")
      .map(({ evidence }) => evidence),
    [],
  );
});
