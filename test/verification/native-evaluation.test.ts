import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { researchProjectControlPaths } from "../../src/conformance/research-project-control-paths.js";
import { readSourceMap } from "../../src/conformance/source-map.js";
import { validateDefinition } from "../../src/conformance/validate-definition.js";
import {
  validateResearchProjectMap,
  validateResearchProjectMeetings,
  validateResearchProjectProfile,
  validateResearchProjectQuestions,
  validateResearchProjectSourcePlacement,
  validateResearchProjectSourceRegister,
} from "../../src/conformance/validate-research-project-controls.js";
import { validateResearchProjectDefinition } from "../../src/conformance/validate-research-project-definition.js";
import {
  projectRecordLink,
  researchRecordSources,
} from "../../src/finish/record-research.js";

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

test("native Research evaluation discovers its isolated project and resolves the prior work", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
  t.after(() => rm(workspace, { force: true, recursive: true }));
  const result = run("stage", "research-reuse", workspace);
  assert.equal(result.status, 0, result.stderr);
  const { trial, fixtureSha256, learnerRoot, learnerAccessRoot, requests } =
    JSON.parse(result.stdout);

  const finder = ".agents/skills/research-project/scripts/find-candidates.zsh";
  const roots = ["CloudStorage", "Volumes"].map((name) =>
    relative(learnerRoot, join(learnerAccessRoot, name)),
  );
  const args = ["--current", ...roots];
  assert.ok(requests[0].includes(`\`${finder} ${args.join(" ")}\``));
  await t.test(
    "copied current finder",
    { skip: !existsSync("/bin/zsh") },
    async () => {
      const selected = spawnSync(join(learnerRoot, finder), args, {
        cwd: learnerRoot,
        env: { HOME: learnerAccessRoot, PATH: "", TMPDIR: tmpdir() },
        encoding: "utf8",
        timeout: 4000,
      });
      assert.equal(selected.status, 0, selected.stderr);
      assert.equal(
        selected.stdout,
        `standard\n${await realpath(learnerRoot)}\n`,
      );
    },
  );

  const read = (path: string) => readFile(join(learnerRoot, path), "utf8");
  const paths = researchProjectControlPaths;
  const [source, definition, sourceRegister, questions, map, schedule] =
    await Promise.all([
      read(paths.profile),
      read(paths.definition),
      read(paths.sourceRegister),
      read(paths.questions),
      read(paths.researchMap),
      read(paths.schedule),
    ]);
  const target = {
    root: learnerRoot,
    key: "discrete-shifts",
    folder: "Discrete Shifts",
    status: "active" as const,
  };
  const entries = (
    await readdir(learnerRoot, { recursive: true, withFileTypes: true })
  ).map((entry) => ({
    path: relative(learnerRoot, join(entry.parentPath, entry.name)),
    kind: entry.isDirectory() ? ("directory" as const) : ("file" as const),
  }));
  const inventory = { projectKey: target.key, entries };
  const meetingPaths = entries
    .filter(({ path }) => path.endsWith("/Meeting.md"))
    .map(({ path }) => path);
  const meetingNotes = Object.fromEntries(
    await Promise.all(
      meetingPaths.map(async (path) => [path, await read(path)] as const),
    ),
  );
  const checks = [
    ...validateResearchProjectDefinition(definition, target),
    ...validateResearchProjectProfile({ source, definition, target }),
    validateResearchProjectMeetings({ inventory, schedule, meetingNotes }),
    validateResearchProjectQuestions(questions),
    validateResearchProjectSourceRegister(sourceRegister),
    validateResearchProjectSourcePlacement({
      source: sourceRegister,
      inventory,
      profile: "generic",
    }),
    validateResearchProjectMap({
      source: map,
      sourceRegister,
      questions,
      inventory,
    }),
  ];
  assert.deepEqual(
    checks
      .filter(({ status }) => status !== "pass")
      .map(({ evidence }) => evidence),
    [],
  );

  const [thread] = JSON.parse(map).threads;
  const [work] = thread.meeting_work;
  const [recordPath] = work.session_records;
  const record = await read(recordPath);
  const frontMatter = /^---\n([\s\S]+?)\n---\n/u.exec(record)?.[1];
  assert.ok(frontMatter);
  const header = parse(frontMatter);
  const scope = {
    meeting: header.meeting,
    unit: header.unit,
    area: "10 Learning" as const,
    basis: "source" as const,
    thread: thread.key,
  };
  assert.equal(header.activity, "learning");
  assert.equal(header.kind, "session");
  assert.deepEqual(
    header.sources.map(({ sourceId }: { sourceId: string }) => sourceId),
    thread.sources,
  );
  assert.deepEqual(
    await researchRecordSources(
      learnerRoot,
      dirname(work.learning_units[0]),
      scope,
      header.sources,
    ),
    header.sources,
  );
  assert.equal(projectRecordLink(map, scope, recordPath), map);

  await writeFile(
    join(workspace, "review", "capture.json"),
    JSON.stringify({
      trial,
      turns: [
        {
          request: requests[0],
          reply: "Fixture only.",
          elapsedMs: 1,
          toolTrace: [],
        },
      ],
    }),
  );
  const grade = () => run("grade", workspace, fixtureSha256);
  assert.equal(
    JSON.parse(grade().stdout).outcome,
    "awaiting-independent-judgment",
  );
  await writeFile(join(learnerAccessRoot, "Volumes", "changed"), "");
  const changed = grade();
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /workspace changed/u);
});
