import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { parseFinishRequest } from "../../src/finish/request.js";
import { actualSchema } from "../../src/finish/time.js";

function jsonExamples(markdown: string): unknown[] {
  return Array.from(markdown.matchAll(/```json\n([\s\S]+?)\n```/gu), (match) =>
    JSON.parse(match[1] ?? ""),
  );
}

test("the copied Finish skill discovers its references and usable runtime examples", async (t) => {
  const fixture = await mkdtemp(join(tmpdir(), "finish-skill-copy-"));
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
      "references/local.md",
      "references/native-task-clock.md",
      "references/operations.md",
      "references/planning.md",
      "references/recovery.md",
    ]
      .map((path) => join(installed, path))
      .sort(),
  );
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
  const examples = [
    ...jsonExamples(skill).map(parseFinishRequest),
    ...(await readRequests("operations.md")),
  ];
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
  assert.match(native, /authorized Mac mini/u);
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
