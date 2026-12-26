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
    for (const [, link] of markdown.matchAll(/\]\(([^)]+\.md)\)/gu)) {
      assert.ok(link);
      await readReferences(join(dirname(path), link));
    }
  }
  await readReferences(join(installed, "SKILL.md"));
  assert.equal(visited.size, 6);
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

  const operations = await readFile(
    join(installed, "references", "operations.md"),
    "utf8",
  );
  const examples = jsonExamples(operations).map(parseFinishRequest);
  assert(examples.some((example) => example.action === "inspect"));
  assert(examples.some((example) => example.action === "resume"));
  const plan = examples.find((example) => example.action === "plan");
  const commit = examples.find(
    (example) => example.action === "commit" && "module" in example.target,
  );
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
  const research = examples.find(
    (example) =>
      example.action === "commit" && "researchProject" in example.target,
  );
  assert(research?.action === "commit" && research.actual?.kind === "reported");
  assert.notEqual(research.evidenceRef, research.actual.ownerTurn);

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
