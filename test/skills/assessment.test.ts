import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { contextualModuleDefinition } from "../fixtures/module-controls.js";
import { morningFixture } from "../fixtures/morning.js";

const request = {
  previous: null,
  kind: "quiz",
  mode: "hint",
  work: "Identified what to compare.",
  next: "Try part b.",
  files: [],
};
async function setup(t: TestContext) {
  const f = await morningFixture(t);
  const root = await realpath(f.moduleRoot);
  const script = join(f.root, "assessment.mjs");
  await copyFile("skills/assessment/scripts/assessment.mjs", script);
  function run(
    args: string[],
    input?: unknown,
    error?: RegExp,
    portable = false,
  ) {
    const p = spawnSync(
      process.execPath,
      [...(portable ? [script] : ["dist/src/cli.js", "assessment"]), ...args],
      {
        encoding: "utf8",
        input: typeof input === "string" ? input : JSON.stringify(input ?? {}),
      },
    );
    if (error) {
      assert.equal(p.status, 2, p.stderr + p.stdout);
      assert.match(p.stderr + p.stdout, error);
      return;
    }
    assert.equal(p.status, 0, p.stderr + p.stdout);
    return JSON.parse(p.stdout);
  }
  return {
    root,
    run,
    register: f.register,
    history: join(root, ".support/assessments/quiz-2"),
    definition: join(root, writtenControlPaths.definition),
  };
}

it("previews, closes and resumes chat-only help across hosts without Task or study effects", async (t) => {
  const { root, run, register, history } = await setup(t);
  const before = await readdir(root);
  const tasks = await readFile(register);
  const args = [root, "quiz-2"];
  assert.deepEqual(run(["inspect", root]).cases, []);
  const { digest } = run(["plan", ...args], request);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(await readdir(root), before);
  run(["finish", ...args, "0".repeat(64)], request, /reviewed plan/);
  const finish = ["finish", ...args, digest];
  assert.equal(run(finish, request, undefined, true).changed, true);
  assert.equal(run(finish, request).changed, false);
  assert.deepEqual(run(["inspect", root], undefined, undefined, true).cases, [
    "quiz-2",
  ]);
  const a = run(["inspect", ...args]);
  assert.equal(a.digest, digest);
  assert.equal(a.checkpoint.next, request.next);
  const more = {
    ...request,
    mode: "check",
    work: "Checked part b.",
    previous: digest,
    next: null,
  };
  const b = run(["plan", ...args], more);
  assert.equal(run(["finish", ...args, b.digest], more).changed, true);
  run(finish, request, /previous/);
  assert.equal(run(["inspect", ...args]).checkpoint.next, null);
  assert.deepEqual((await readdir(history)).sort(), [
    "000001.json",
    "000002.json",
  ]);
  assert.deepEqual(await readFile(register), tasks);
  assert.deepEqual(
    (await readdir(root)).filter((x) => x !== ".support"),
    before,
  );
  await writeFile(join(history, "000001.json"), "{}");
  run(["inspect", ...args], undefined, /checkpoint/);
});
it("binds a revision to declared homes, exact files, identity and parent", async (t) => {
  const { root, run, definition } = await setup(t);
  await writeFile(definition, contextualModuleDefinition());
  const work = "40 Projects and Labs/10 Projects/30 Working/Draft";
  const hidden = `${work}/.support`;
  await mkdir(join(root, hidden), { recursive: true });
  const file = `${work}/MH2100_Proposal.docx`;
  const support = `${hidden}/review.md`;
  await writeFile(join(root, file), "First draft");
  await writeFile(join(root, support), "Review");
  const q = {
    ...request,
    kind: "project",
    mode: "revision",
    files: [
      { path: file, role: "editable" },
      { path: support, role: "support" },
    ],
  };
  const args = [root, "proposal"];
  const p = run(["plan", ...args], q, undefined, true);
  const finish = ["finish", ...args, p.digest];
  await writeFile(join(root, file), "Student changes");
  run(finish, q, /reviewed plan/);
  await writeFile(join(root, file), "First draft");
  assert.equal(run(finish, q).changed, true);
  assert.deepEqual(run(["inspect", ...args]).drift, []);
  await writeFile(join(root, file), "New work");
  assert.deepEqual(run(["inspect", ...args]).drift, [file]);
  run(finish, q, /reviewed plan|previous/);
  assert.equal(await readFile(join(root, file), "utf8"), "New work");
  await writeFile(
    definition,
    contextualModuleDefinition().replace("MH2100", "XX1234"),
  );
  run(["inspect", ...args], undefined, /Definition/);
});
it("holds invalid paths, disabled categories, drift, unknown effects and forks", async (t) => {
  const { root, run, history } = await setup(t);
  const q = "30 Assessments/10 Quizzes";
  await mkdir(join(root, q, "Folder"), { recursive: true });
  const doc = `${q}/MH2100_Quiz_02.pdf`;
  await writeFile(join(root, doc), "Question");
  const args = [root, "quiz-2"];
  const plan = ["plan", ...args];
  const payload = (path: string) => ({
    ...request,
    mode: "solution",
    files: [{ path, role: "deliverable" }],
  });
  run(plan, { ...request, task: "complete" }, /request/);
  run(plan, '{"kind":"quiz","kind":"assignment"}', /JSON/);
  run(["inspect", root, ".."], undefined, /case/);
  run(plan, { ...payload(doc), kind: "assignment" }, /home/);
  for (const path of [
    `${q}/Folder/MH2100_Quiz.pdf`,
    `${q}/../MH2100_Test.pdf`,
    `${q}/.support/MH2100_Support.pdf`,
    "00 Module Admin/30 Task Register.json",
  ])
    run(plan, payload(path), /path|home/);
  const p = run(plan, payload(doc));
  const alt = `${q}/MH2100_Quiz_03.pdf`;
  await symlink(join(root, doc), join(root, alt));
  run(plan, payload(alt), /symbolic link|ordinary/);
  run(["finish", ...args, p.digest], payload(doc));
  await copyFile(
    join(history, "000001.json"),
    join(history, "000001 (1).json"),
  );
  run(["inspect", ...args], undefined, /history/);
});
it("retries interruption before writing and after publishing a complete checkpoint", async (t) => {
  for (const when of ["open", "link"]) {
    const { root, run, history } = await setup(t);
    const args = [root, "quiz-2"];
    const { digest } = run(["plan", ...args], request);
    const hook = `
     import fs from "node:fs/promises";
     import {syncBuiltinESMExports} from "node:module";
     const method="${when}";
     const original=fs[method];
     fs[method]=async function(path,flags,...rest){
       const result=await original(path,flags,...rest);
       if(path.includes("/.support/assessments/quiz-2/")&&(method==="link"||flags==="wx"))process.exit(71);
       return result;
     };
     syncBuiltinESMExports();`;
    const finish = ["finish", ...args, digest];
    const stopped = spawnSync(
      process.execPath,
      [
        `--import=data:text/javascript,${encodeURIComponent(hook)}`,
        "dist/src/cli.js",
        "assessment",
        ...finish,
      ],
      { encoding: "utf8", input: JSON.stringify(request) },
    );
    assert.equal(stopped.status, 71, stopped.stderr);
    assert.equal(run(["inspect", ...args]).count, when === "link" ? 1 : 0);
    assert.equal(
      run(finish, request, undefined, true).changed,
      when === "open",
    );
    assert.equal(run(finish, request).changed, false);
    assert.deepEqual(
      (await readdir(history)).filter((file) => file.endsWith(".json")),
      ["000001.json"],
    );
    assert.equal(run(["inspect", ...args]).digest, digest);
  }
});
it("will not follow a linked support directory or create a case outside its Module", async (t) => {
  const { root, run } = await setup(t);
  await symlink(join(root, "00 Module Admin"), join(root, ".support"));
  run(["plan", root, "quiz-2"], request, /directory/);
  assert.ok(
    !(await readdir(join(root, "00 Module Admin"))).includes("assessments"),
  );
});
