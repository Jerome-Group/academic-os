import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { sha256 } from "../../src/checksum.js";
import { parseFinishRequest } from "../../src/finish/request.js";
import { actualSchema } from "../../src/finish/time.js";

function jsonExamples(markdown: string): unknown[] {
  return Array.from(markdown.matchAll(/```json\n([\s\S]+?)\n```/gu), (match) =>
    JSON.parse(match[1] ?? ""),
  );
}

test("the copied Finish skill discovers its references and usable runtime examples", async (t) => {
  const fixture = await realpath(
    await mkdtemp(join(tmpdir(), "finish-skill-copy-")),
  );
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const installed = join(fixture, "finish");
  await cp("skills/finish", installed, { recursive: true });

  const manifest = parse(
    await readFile(join(installed, "agents", "openai.yaml"), "utf8"),
  );
  assert.notEqual(manifest.policy?.allow_implicit_invocation, false);
  const skill = await readFile(join(installed, "SKILL.md"), "utf8");
  const header = parse(/^---\n([\s\S]+?)\n---/u.exec(skill)?.[1] ?? "");
  assert.equal(header.name, "finish");
  assert.notEqual(header["disable-model-invocation"], true);

  const visited = new Set<string>();
  async function readReferences(path: string): Promise<void> {
    if (visited.has(path)) return;
    visited.add(path);
    const markdown = await readFile(path, "utf8");
    for (const [, link] of markdown.matchAll(
      /\]\(([^)#]+\.md)(?:#[^)]*)?\)/gu,
    )) {
      assert.ok(link);
      await readReferences(join(dirname(path), link));
    }
  }
  await readReferences(join(installed, "SKILL.md"));
  assert.deepEqual(
    [...visited].sort(),
    [
      "SKILL.md",
      "references/artifacts.md",
      "references/effort.md",
      "references/history.md",
      "references/local.md",
      "references/native-task-clock.md",
      "references/operations.md",
      "references/planning.md",
      "references/recovery.md",
      "references/routine.md",
    ]
      .map((path) => join(installed, path))
      .sort(),
  );
  const historyPath = join(installed, "references", "history.md");
  for (const route of ["learn/SKILL.md", "research-project/SKILL.md"]) {
    const copied = join(fixture, route);
    await mkdir(dirname(copied), { recursive: true });
    await cp(join("skills", route), copied);
    const markdown = await readFile(copied, "utf8");
    const destinations = Array.from(
      markdown.matchAll(/\]\(([^)]+)\)/gu),
      ([, link]) => join(dirname(copied), link ?? ""),
    );
    assert.ok(destinations.includes(historyPath));
  }
  const localPath = join(installed, "references", "local.md");
  assert.ok(visited.has(localPath));
  const local = await readFile(localPath, "utf8");
  assert.match(local, /malformed configured target stays\s+pending/u);
  assert.match(local, /publication digest and pending effects/u);
  assert.match(local, /unknown create pending/u);
  assert.match(
    local,
    /verify both endpoints, identity, and completion status/u,
  );

  async function readRequests(reference: string) {
    const text = await readFile(
      join(installed, "references", reference),
      "utf8",
    );
    return jsonExamples(text).map(parseFinishRequest);
  }
  const examples = jsonExamples(skill).map(parseFinishRequest);
  const inspections = examples.filter(
    (example) => example.action === "inspect",
  );
  const routine = await readFile(
    join(installed, "references", "routine.md"),
    "utf8",
  );
  const reviewed = jsonExamples(routine) as {
    record: { sources: { file: string }[]; artifacts: { path: string }[] };
  }[];
  assert.equal(reviewed.length, inspections.length);
  for (const [index, input] of reviewed.entries()) {
    const inspection = inspections[index];
    assert(inspection?.recordCursor);
    const { target, recordCursor } = inspection;
    assert(!("definitionSha256" in target));
    const research = "researchProject" in target;
    const root = join(
      fixture,
      research ? target.researchProject : target.module,
    );
    const definition = research
      ? "00 Project Admin/10 Project Definition.json"
      : "00 Module Admin/10 Module Definition.json";
    const definitionBytes = JSON.stringify(
      research
        ? {
            project: {
              folder: target.researchProject,
              key: target.researchProject,
            },
          }
        : { module: { code: target.module } },
    );
    const citations = [
      ...input.record.sources.map(({ file }) => file),
      ...input.record.artifacts.map(({ path }) => path),
    ];
    for (const path of [definition, ...citations]) {
      const destination = join(root, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(
        destination,
        path === definition ? definitionBytes : path,
      );
    }
    const report = join(fixture, "startup.json");
    const inputFile = join(fixture, "reviewed.json");
    await writeFile(
      report,
      JSON.stringify({
        command: "finish",
        schemaVersion: 1,
        outcome: "inspected",
        target,
        definitionSha256: sha256(definitionBytes),
        workspace: { cursor: recordCursor },
      }),
    );
    await writeFile(inputFile, JSON.stringify(input));
    const helper = join(installed, "scripts", "compose.mjs");
    const snapshot = join(fixture, "snapshot.json");
    const captured = spawnSync(
      process.execPath,
      [helper, "--snapshot", root, ...citations],
      { encoding: "utf8" },
    );
    assert.equal(captured.status, 0, captured.stderr);
    await writeFile(snapshot, captured.stdout);
    const compose = () =>
      spawnSync(process.execPath, [helper, root, report, inputFile, snapshot], {
        encoding: "utf8",
      });
    const result = compose();
    assert.equal(result.status, 0, result.stderr);
    examples.push(parseFinishRequest(JSON.parse(result.stdout)));
    if (recordCursor.area === "10 Lectures") {
      const { artifacts } = input.record;
      const retry = async (changes: object) => {
        await writeFile(
          inputFile,
          JSON.stringify({ ...input, record: { ...input.record, ...changes } }),
        );
        return compose();
      };
      for (const changes of [
        { artifacts: [] },
        { artifacts: artifacts.slice(0, 1) },
        { artifacts: artifacts.slice(1) },
        { artifacts: artifacts.map((item) => ({ ...item, inspected: false })) },
        { artifacts: artifacts.map((item) => ({ ...item, role: "notes" })) },
        { sources: [] },
        { status: "complete", artifacts: [], outstanding: [] },
        {
          status: "complete",
          artifacts: [],
          outstanding: ["Walkthrough pending because TeX is unavailable."],
        },
      ]) {
        const missing = await retry(changes);
        assert.equal(missing.status, 2, JSON.stringify(changes));
        assert.match(missing.stderr, /walkthrough/u);
        assert.equal(missing.stdout, "");
      }
      const pending = await retry({
        artifacts: [],
        outstanding: ["Walkthrough pending because TeX is unavailable."],
      });
      assert.equal(pending.status, 0, pending.stderr);
      parseFinishRequest(JSON.parse(pending.stdout));
    }
  }
  const lecture = examples.find(
    (example) => example.action === "commit" && example.kind === "lecture",
  );
  assert(lecture?.action === "commit" && lecture.record?.status === "partial");
  assert.equal(lecture.record.sources[0]?.locator, "Slides 1–5");
  assert.equal(lecture.record.scope.area, "10 Lectures");
  assert.equal(lecture.record.artifacts.length, 2);
  const moduleInspect = examples.find(
    (example) => example.action === "inspect" && "module" in example.target,
  );
  const module = examples.find(
    (example) => example.action === "commit" && "module" in example.target,
  );
  assert(
    moduleInspect?.action === "inspect" &&
      module?.action === "commit" &&
      module.actual?.kind === "measured" &&
      module.record?.status === "partial",
  );
  assert.deepEqual(moduleInspect.target, module.target);
  assert.equal(moduleInspect.taskId, module.record.openTask?.taskId);
  assert.equal(module.task, undefined);
  assert.equal(module.actual.intervals.length, 2);
  assert(
    Date.parse(module.actual.intervals[0]?.end ?? "") <
      Date.parse(module.actual.intervals[1]?.start ?? ""),
  );
  assert(module.record.sources[0]?.locator);
  assert(module.record.artifacts.some(({ role }) => role === "attempt"));
  assert(module.record.artifacts.some(({ inspected }) => inspected));
  assert(module.record.outstanding.length > 0);

  const research = examples.find(
    (example) =>
      example.action === "commit" && "researchProject" in example.target,
  );
  assert(
    research?.action === "commit" &&
      research.actual?.kind === "measured" &&
      research.record?.status === "partial" &&
      "meeting" in research.record.scope,
  );
  assert.equal(research.kind, "research-learning");
  assert.equal(research.actual.intervals.length, 2);
  assert(
    Date.parse(research.actual.intervals[0]?.end ?? "") <
      Date.parse(research.actual.intervals[1]?.start ?? ""),
  );
  assert.equal(research.record.scope.basis, "source");
  assert(research.record.sources[0]?.sourceId);
  const [tex, pdf] = research.record.artifacts;
  assert(tex?.role === "walkthrough" && tex.path.endsWith(".tex"));
  assert(pdf?.role === "walkthrough" && pdf.inspected);
  assert.equal(pdf.path, tex.path.replace(/\.tex$/u, ".pdf"));
  const researchInspect = examples.find(
    (example) =>
      example.action === "inspect" && "researchProject" in example.target,
  );
  assert(researchInspect?.action === "inspect");
  assert.deepEqual(researchInspect.target, research.target);
  const { area, meeting, unit } = research.record.scope;
  assert.deepEqual(researchInspect.recordCursor, { area, meeting, unit });
  assert.equal(researchInspect.taskId, research.record.openTask?.taskId);
  assert.equal(research.task, undefined);

  const recovery = await readRequests("recovery.md");
  const resume = recovery.find(({ action }) => action === "resume");
  assert(resume?.action === "resume");
  assert.deepEqual(resume.target, research.target);
  assert.equal(resume.sessionId, research.sessionId);
  assert.equal(resume.activityId, research.activityId);

  const planning = await readRequests("planning.md");
  assert(
    planning.some(
      (example) => example.action === "inspect" && example.forecast,
    ),
  );
  const plan = planning.find(({ action }) => action === "plan");
  const commit = planning.find(({ action }) => action === "commit");
  assert(plan?.action === "plan" && commit?.action === "commit");
  assert.deepEqual(plan.target, commit.target);
  assert.equal(plan.sessionId, commit.sessionId);
  assert.equal(plan.activityId, commit.activityId);
  assert(commit.supersedes);
  assert.equal(commit.plan, undefined);
  assert.equal(plan.task?.name, "create");
  assert.equal(commit.task?.name, "complete");
  assert(commit.record?.sources[0]?.file);
  assert(commit.record?.artifacts.some(({ inspected }) => inspected));

  const native = await readFile(
    join(installed, "references", "native-task-clock.md"),
    "utf8",
  );
  const editorOrder = /originating machine first[\s\S]*Mac mini only if/u;
  assert.match(skill, editorOrder);
  assert.match(native, editorOrder);
  assert.match(native, /same Task before another edit/u);
  for (const reference of visited) {
    const text = await readFile(reference, "utf8");
    assert.doesNotMatch(
      text,
      /on the authorized Mac mini|use the Mini’s computer-use connection|on the Mac mini\b/iu,
      reference,
    );
  }
  assert.match(native, /tasks_read_register.*research_tasks_read_register/u);
  const clocks = jsonExamples(native).map(parseFinishRequest);
  const prepare = clocks.find(
    (example) => example.action === "clock" && example.stage === "prepare",
  );
  const witness = clocks.find(
    (example) => example.action === "clock" && example.stage === "witness",
  );
  assert(prepare?.action === "clock" && witness?.action === "clock");
  assert.deepEqual(prepare.target, commit.target);
  assert.equal(witness.activityId, commit.activityId);
  assert.equal(witness.taskId, commit.task?.taskId);
  assert.equal(witness.digest, prepare.digest);
  assert.deepEqual(witness.interval, prepare.interval);
  assert(Date.parse(witness.observedAt) > Date.parse(prepare.observedAt));

  const effort = await readFile(
    join(installed, "references", "effort.md"),
    "utf8",
  );
  assert.match(
    effort,
    /`turnLimit: 10`.*`itemLimit: 100`.*`includeOutputs: false`/u,
  );
  const [example] = jsonExamples(effort);
  assert.ok(example);
  const result = spawnSync(
    process.execPath,
    [join(installed, "scripts", "effort.mjs")],
    {
      input: JSON.stringify(example),
      encoding: "utf8",
      cwd: fixture,
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const { sessionId, activities } = JSON.parse(result.stdout);
  assert.ok(sessionId);
  assert.equal(activities.length, 1);
  assert.equal(activities[0].activityId, "lesson");
  assert.equal(actualSchema.parse(activities[0].actual).kind, "estimated");
});
