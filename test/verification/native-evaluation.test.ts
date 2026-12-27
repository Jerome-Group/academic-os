import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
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
  const find = (mode: string) =>
    spawnSync(join(learnerRoot, finder), [mode, ...roots], {
      cwd: learnerRoot,
      env: { HOME: learnerAccessRoot, PATH: "", TMPDIR: tmpdir() },
      encoding: "utf8",
      timeout: 4000,
    });
  const request: string = requests[0];
  assert.deepEqual(
    Array.from(request.matchAll(/`(\.\.\/[^`]+)`/gu), (match) => match[1]),
    roots,
  );
  assert.doesNotMatch(request, /--(?:current|learning-chat|exercise-chat)\b/u);
  await t.test(
    "copied current finder",
    { skip: !existsSync("/bin/zsh") },
    async () => {
      const selected = find("--current");
      assert.equal(selected.status, 0, selected.stderr);
      assert.equal(
        selected.stdout,
        `standard\n${await realpath(learnerRoot)}\n`,
      );
    },
  );

  await t.test(
    "copied scoped chat finder",
    { skip: process.platform !== "darwin" },
    async () => {
      const selected = find("--learning-chat");
      assert.equal(selected.status, 0, selected.stderr);
      const [route, root, packet] = selected.stdout.trimEnd().split("\n");
      assert.equal(route, "standard");
      assert.equal(root, await realpath(learnerRoot));
      assert.ok(packet);
      const { controls } = JSON.parse(packet);
      assert.equal(controls.router.stock, true);
      assert.equal(controls.procedure.scope, "learning");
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

test("native evaluation stages every teaching dialogue and selects its copied source target", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
  t.after(() => rm(workspace, { force: true, recursive: true }));
  const listed = run("list");
  assert.equal(listed.status, 0, listed.stderr);
  const catalog: {
    id: string;
    kind: string;
    turns: number;
    target?: string;
  }[] = JSON.parse(listed.stdout);
  assert.deepEqual(
    catalog.map(({ id }) => id).sort(),
    [
      "annotated-lecture-resume",
      "bounds-visual-transfer",
      "broken-display",
      "chat-math-derivation-repair",
      "cheatsheet-entry-lookup",
      "cheatsheet-manifest",
      "completed-attempt",
      "first-error",
      "hint-then-answer",
      "known-result",
      "moving-bounds",
      "moving-constraint",
      "overlapping-counts",
      "path-only",
      "pdf-assessment",
      "pdf-assessment-adjacent",
      "proof-construction",
      "quick-whole-lecture",
      "research-reuse",
      "scoped-grade-then-answer",
      "show-region",
      "swept-region",
      "tutorial-interruption",
    ].sort(),
  );
  for (const { id, kind, target, turns } of catalog) {
    const root = await mkdtemp(join(workspace, `${id}-`));
    const result = run("stage", id, root);
    assert.equal(result.status, 0, result.stderr);
    const staged = JSON.parse(result.stdout);
    assert.equal(staged.requests.length, turns);
    const fixture = JSON.parse(
      await readFile(join(root, "review", "fixture.json"), "utf8"),
    );
    for (const [criterion, example] of Object.entries(fixture.controls ?? {})) {
      assert.ok(fixture.criteria[criterion], `Unknown ${id} control criterion`);
      assert.equal(typeof example, "string");
      assert.ok(!JSON.stringify(staged).includes(example as string));
    }
    for (const { fromTurn, atTurn, text } of staged.selections ?? []) {
      assert.ok(fromTurn < atTurn);
      assert.ok(
        staged.requests[fromTurn - 1].includes("quote") ||
          staged.requests[fromTurn - 1].includes(text),
      );
      assert.ok(staged.requests[atTurn - 1].includes(text));
    }
    if (kind !== "module") continue;
    const map = await readFile(
      join(staged.learnerRoot, "00 Module Admin/40 Source Map.json"),
      "utf8",
    );
    assert.equal(readSourceMap(map).kind, "valid", id);
    if (!target || process.platform !== "darwin") continue;
    const reader = spawnSync(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        ".agents/skills/learn/scripts/read-source-map.js",
        staged.learnerRoot,
        "--lesson",
        target,
      ],
      { cwd: staged.learnerRoot, encoding: "utf8", timeout: 4000 },
    );
    assert.equal(reader.status, 0, `${id}: ${reader.stderr}`);
    const checked = JSON.parse(reader.stdout);
    assert.equal(checked.sourceMap.selection?.name, target, id);
    if (id === "annotated-lecture-resume") {
      const [source] = checked.sourceMap.units[0].source.lectures;
      assert.equal(
        source,
        "10 Learning Materials/10 Lecture Materials/11 Fixed-point tests.pdf",
      );
      const bytes = await readFile(join(staged.learnerRoot, source));
      assert.equal(bytes.subarray(0, 5).toString("ascii"), "%PDF-");
    }
    if (id === "pdf-assessment-adjacent") {
      const sources = checked.sourceMap.units[0].source.tutorials[0].sources;
      const scheme = sources.find(
        ({ role }: { role: string }) => role === "marking scheme",
      );
      assert.match(
        scheme.locator,
        /144 dpi.*x=0 y=0 width=1224 height=270 pixels/u,
      );
      assert.doesNotMatch(JSON.stringify(checked), /ANSWER-KEY-RESERVED/u);
    }
    assert.ok(checked.lesson?.profile, id);
  }
});

test("native cheatsheet lookup binds the released edition and stages a private rubric", async (t) => {
  for (const scenario of ["cheatsheet-entry-lookup", "cheatsheet-manifest"]) {
    const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
    t.after(() => rm(workspace, { force: true, recursive: true }));
    const result = run("stage", scenario, workspace);
    assert.equal(result.status, 0, result.stderr);
    const { learnerRoot, renderRoot, requests } = JSON.parse(result.stdout);
    const fixture = JSON.parse(
      await readFile(join(workspace, "review", "fixture.json"), "utf8"),
    );
    const release =
      "10 Learning Materials/30 Personal Notes/Final Reference.pdf";
    const digest = createHash("sha256")
      .update(await readFile(join(learnerRoot, release)))
      .digest("hex");
    const profile = await readFile(
      join(learnerRoot, "00 Module Admin/00 Module Profile.md"),
      "utf8",
    );
    if (scenario === "cheatsheet-manifest") {
      assert.ok(!profile.includes(digest));
      const manifest = JSON.parse(
        await readFile(
          join(
            learnerRoot,
            "10 Learning Materials/30 Personal Notes/support/final-reference/manifest.json",
          ),
          "utf8",
        ),
      );
      assert.equal(manifest.artifact.release_pdf, release);
      assert.equal(manifest.release.pdf_sha256, digest);
    } else {
      assert.ok(profile.includes(release));
      assert.ok(profile.includes(digest));
    }
    assert.equal(fixture.inputs[release].sha256, digest);
    const archived = Object.keys(fixture.inputs).find((path) =>
      path.endsWith("/history/Final Reference.pdf"),
    );
    assert.ok(archived);
    assert.notEqual(fixture.inputs[archived].sha256, digest);
    assert.ok(fixture.inputs[".agents/skills/cheatsheet/SKILL.md"]);
    assert.ok(fixture.criteria.printedFormula);
    assert.ok(fixture.controls.decision);
    assert.equal(renderRoot, join(workspace, "render"));
    assert.deepEqual(await readdir(renderRoot), []);
    assert.ok(requests[3].includes("../render/cheatsheet-follow-up.md"));
    assert.doesNotMatch(
      JSON.stringify(requests),
      /4\/3|right column|released edition/u,
    );
  }
});

test("native visual grading binds independent verdicts to render evidence outside the immutable inputs", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "aos-native-evaluation-"));
  t.after(() => rm(workspace, { force: true, recursive: true }));
  const result = run("stage", "bounds-visual-transfer", workspace);
  assert.equal(result.status, 0, result.stderr);
  const { trial, fixtureSha256, learnerRoot, requests, renderRoot } =
    JSON.parse(result.stdout);
  assert.equal(renderRoot, join(workspace, "render"));
  assert.match(requests[0], /read and write \.\.\/render\//u);
  const review = join(workspace, "review");
  const fixture = JSON.parse(
    await readFile(join(review, "fixture.json"), "utf8"),
  );
  const capture = join(review, "capture.json");
  const turns = requests.map((request: string) => ({
    request,
    reply: "Fixture only: the plot is supplied separately.",
    elapsedMs: 20,
    firstSubstantiveMs: 10,
    toolTrace: [],
  }));
  await writeFile(capture, JSON.stringify({ trial, turns }));
  const image = join(renderRoot, "diagram.svg");
  const original =
    '<svg xmlns="http://www.w3.org/2000/svg"><text y="20">Ceiling</text></svg>';
  await writeFile(image, original);
  const grade = () => run("grade", workspace, fixtureSha256);
  const pending = grade();
  assert.equal(pending.status, 2, pending.stderr);
  const observation = JSON.parse(pending.stdout);
  assert.equal(observation.outcome, "awaiting-independent-judgment");
  assert.equal(observation.workspace, "unchanged");
  assert.deepEqual(observation.firstSubstantiveMsByTurn, [10, 10]);
  assert.equal(
    observation.rendered["diagram.svg"].sha256,
    createHash("sha256").update(original).digest("hex"),
  );
  const judgment = {
    fixtureSha256,
    captureSha256: observation.captureSha256,
    renderSha256: observation.renderSha256,
    reviewer: "fixture observer",
    criteria: Object.fromEntries(
      Object.keys(fixture.criteria).map((criterion) => [
        criterion,
        {
          verdict: "pass",
          evidence: "Placeholder for unrelated test criterion.",
        },
      ]),
    ),
  };
  const saveJudgment = () =>
    writeFile(join(review, "judgment.json"), JSON.stringify(judgment));
  judgment.criteria.delivery = {
    verdict: "unverifiable",
    evidence:
      "Observer cannot see native chat; only the SVG bytes were captured.",
  };
  await saveJudgment();
  const partial = grade();
  assert.equal(partial.status, 2, partial.stderr);
  assert.equal(JSON.parse(partial.stdout).outcome, "partial");
  judgment.criteria.presentation = {
    verdict: "fail",
    evidence:
      "The SVG contains only one label, with no axes or allowed region.",
  };
  await saveJudgment();
  const failed = grade();
  assert.equal(failed.status, 2, failed.stderr);
  assert.equal(JSON.parse(failed.stdout).outcome, "failed");

  await writeFile(image, original.replace("Ceiling", "Floor"));
  assert.match(grade().stderr, /different render evidence/u);
  await writeFile(image, original);
  await symlink(image, join(renderRoot, "alias.svg"));
  assert.match(grade().stderr, /Expected an ordinary file/u);
  await rm(join(renderRoot, "alias.svg"));

  const campusWrite = join(learnerRoot, "diagram.svg");
  await writeFile(campusWrite, original);
  assert.match(grade().stderr, /Learner workspace changed/u);
  await rm(campusWrite);
  assert.equal(grade().stdout, failed.stdout);
});
