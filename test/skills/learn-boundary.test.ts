import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";

const compileInvocation = /latexmk|-auxdir|-outdir/u;

const systemConfiguration = /academic-os\.config\.json/u;

async function readSkillText(): Promise<string> {
  const parts = await Promise.all(
    [
      "skills/learn/SKILL.md",
      "skills/learn/routes.md",
      "skills/learn/agents/openai.yaml",
    ].map((path) => readFile(path, "utf8")),
  );
  return parts.join("\n");
}

describe("the learn skill", () => {
  it("documents exact-path selection and the installed reader", async () => {
    const skill = await readFile("skills/learn/SKILL.md", "utf8");
    assert.ok(skill.includes("/usr/bin/osascript"));
    assert.ok(skill.includes("scripts/read-source-map.js"));
    assert.ok(skill.includes("<module-root>"));
    assert.ok(skill.includes("[routes.md](routes.md)"));
    assert.match(skill, /--lesson "<unit or block>"/u);
    const routes = await readFile("skills/learn/routes.md", "utf8");
    assert.match(routes, /For an absolute path, resolve that exact directory/u);
    assert.match(routes, /Ask when a path is relative/u);
    assert.match(routes, /State the resolved\s+folder/u);
    assert.match(routes, /Stop on absence or an unresolved\s+placeholder/u);
  });

  it("searches both mounts without unmatched-glob failures or duplicate roots", {
    skip: process.platform !== "darwin",
  }, async (t) => {
    const skill = await readFile("skills/learn/routes.md", "utf8");
    const shell = skill.match(/```bash\n(.*?)\n *```/su)?.[1];
    assert.ok(shell);
    const scratch = await mkdtemp(
      join(await realpath(tmpdir()), "learn-mounts-"),
    );
    t.after(() => rm(scratch, { recursive: true, force: true }));
    const volumes = join(scratch, "Volumes");
    const cloud = join(
      scratch,
      "Library/CloudStorage/GoogleDrive-fixture/My Drive/Modules",
    );
    const mounted = join(volumes, "Test Drive/My Drive/Modules");
    const module = join(cloud, "Y2S1/AB1234");
    const alias = join(mounted, "Y2S1/AB1234");
    const competing = join(mounted, "Y1S1/AB1234");
    const find = async () =>
      (
        await promisify(execFile)(
          "/bin/bash",
          ["-ec", shell.replace("/Volumes", '"$HOME"/Volumes')],
          {
            env: { HOME: scratch, code: "AB1234" },
          },
        )
      ).stdout
        .trim()
        .split("\n")
        .filter(Boolean);
    assert.deepEqual(await find(), []);
    await mkdir(module, { recursive: true });
    assert.deepEqual(await find(), [module]);
    await mkdir(join(mounted, "Y2S1"), { recursive: true });
    await symlink(module, alias);
    assert.deepEqual(await find(), [module]);
    await mkdir(competing, { recursive: true });
    assert.deepEqual(await find(), [module, competing].sort());
  });

  it("keeps system configuration out of the installed routing instructions", async () => {
    assert.equal(systemConfiguration.test(await readSkillText()), false);
  });

  it("uses the copied reader through the pinned Teaching route", async () => {
    const [router, procedure] = await Promise.all([
      readFile("seed-templates/AGENTS.template.md", "utf8"),
      readFile("seed-templates/docs/20 Teaching Procedure.template.md", "utf8"),
    ]);
    for (const text of [router, procedure]) {
      assert.ok(text.includes("`/learn`"));
      assert.ok(text.includes("`00 Module Admin/40 Source Map.json`"));
    }
    assert.match(router, /installed `\/learn` reader/u);
    assert.match(procedure, /copied skill's reader/u);
  });

  it("leaves compile invocation to the pinned procedure", async () => {
    assert.equal(compileInvocation.test(await readSkillText()), false);
  });

  it("delegates continuation and record interpretation to the live procedure", async () => {
    const skill = await readFile("skills/learn/routes.md", "utf8");
    assert.match(skill, /Resolve the exact area and target under/u);
    assert.ok(
      skill.includes("Session path → 1. Resolve the activity and target"),
    );
    assert.doesNotMatch(
      skill,
      /earliest target|compare `target` plus `status`/u,
    );
  });

  it("defers preference order to the live procedure", async () => {
    const [skill, procedure] = await Promise.all([
      readFile("skills/learn/routes.md", "utf8"),
      readFile("seed-templates/docs/20 Teaching Procedure.template.md", "utf8"),
    ]);

    assert.match(skill, /preferences named in the Teaching Procedure/u);
    const sharedPreferences = procedure.indexOf(
      "`70 Learning/templates/preferences.md`",
    );
    const localPreferences = procedure.indexOf(
      "`70 Learning/preferences.local.md`",
    );
    assert.ok(sharedPreferences >= 0 && localPreferences > sharedPreferences);
    assert.match(procedure.slice(sharedPreferences, localPreferences), /then/u);
  });

  it("delegates final modes and exact review closeout to the pinned procedure", async () => {
    const [skill, procedure] = await Promise.all([
      readFile("skills/learn/routes.md", "utf8"),
      readFile("seed-templates/docs/20 Teaching Procedure.template.md", "utf8"),
    ]);
    assert.ok(skill.includes("**Past finals**"));
    assert.match(
      procedure,
      /latest request to select the paper, question scope and activity/u,
    );
    assert.match(procedure, /30-minute Final Review/u);
    assert.ok(procedure.includes("**Generated walkthrough**"));
    assert.ok(procedure.includes("`tasks_final_study`"));
    assert.ok(procedure.includes("`mode: final-review`"));
    assert.match(procedure, /same ID reads completed/u);
    assert.match(
      procedure,
      /needs no submitted script,\s+mark, or graded feedback/u,
    );
  });

  it("documents Final Review preparation, chat readback and partial scope", async () => {
    const procedure = await readFile(
      "seed-templates/docs/20 Teaching Procedure.template.md",
      "utf8",
    );
    const prepare = procedure.indexOf("### Prepare and open the Final Review");
    const discuss = procedure.indexOf(
      "### Discuss and record the Final Review",
    );
    const closeout = procedure.indexOf("Follow step 7", discuss);
    assert.ok(prepare >= 0 && discuss > prepare && closeout > discuss);
    const preparation = procedure.slice(prepare, discuss);
    const discussion = procedure.slice(discuss, closeout);
    assert.match(
      preparation,
      /tutorial-solution-writeup\.tex.*every question and\s+subpart/su,
    );
    assert.match(preparation, /tutorial-concepts-consolidation\.tex/u);
    assert.match(
      preparation,
      /Verify changed pairs[\s\S]*open them in the current chat and check that they are visible/u,
    );
    assert.match(preparation, /Continue from checked sources/u);
    assert.match(discussion, /Explain the reasoning directly/u);
    assert.match(discussion, /Owner's requested scope for a partial\s+review/u);
    assert.match(discussion, /Preparation alone carries no\s+review coverage/u);
  });

  it("links question-level Final Review evidence to the cheatsheet procedure", async () => {
    const [teaching, cheatsheet] = await Promise.all([
      readFile("seed-templates/docs/20 Teaching Procedure.template.md", "utf8"),
      readFile(
        "seed-templates/docs/40 Cheatsheet Procedure.template.md",
        "utf8",
      ),
    ]);
    assert.match(
      teaching,
      /For discussed subparts, record[\s\S]*generated artifact locator/u,
    );
    assert.match(
      teaching,
      /would help the cheatsheet, with its source locator and reason/u,
    );
    assert.ok(cheatsheet.includes("mode: final-review"));
    assert.match(cheatsheet, /unresolved steps and candidate sheet items/u);
    assert.match(cheatsheet, /Check the mathematics against the issued paper/u);
    assert.match(
      cheatsheet,
      /unaided\s+success only when the record shows it/u,
    );
  });

  it("applies the instructor's worked-solution standard to Final Review and other activities", async () => {
    const procedure = await readFile(
      "seed-templates/docs/20 Teaching Procedure.template.md",
      "utf8",
    );
    assert.match(
      procedure,
      /Apply the\s+\*\*Worked-solution standard\*\* from step 3 to every question/u,
    );
    const standard = procedure.split("#### Worked-solution standard")[1];
    assert.ok(standard);
    assert.match(
      standard,
      /every tutorial, exercise set, assignment, past paper and Final Review writeup/u,
    );
    assert.match(
      standard,
      /across\s+the Source Map, including multiple units/u,
    );
    assert.match(standard, /issued marking scheme or official solution/u);
    assert.match(
      standard,
      /When official guidance is absent\s+or compressed, use the relevant lecture notes and instructor worked examples, including\s+comparable issued solutions from the same course/u,
    );
    assert.match(
      standard,
      /notation, hypotheses and proof conventions\. Justify key inferences/u,
    );
  });

  it("routes the issued question and solution to their ordered TeX environments", async () => {
    const [procedure, router, template] = await Promise.all([
      readFile("seed-templates/docs/20 Teaching Procedure.template.md", "utf8"),
      readFile("seed-templates/AGENTS.template.md", "utf8"),
      readFile(
        "seed-templates/70 Learning/templates/tutorial-solution-writeup.template.tex",
        "utf8",
      ),
    ]);
    assert.match(
      router.replace(/\s+/gu, " "),
      /\*\*Assessments\*\*[^*]*worked solutions and past papers,[^*]*`docs\/20 Teaching Procedure\.md`/iu,
    );
    assert.match(
      procedure.replace(/\s+/gu, " "),
      /assignment, past paper[^.]*complete verbatim issued question before its solution\.[^.]*wording, hypotheses, notation, data, tables, figures/u,
    );
    assert.match(
      procedure,
      /Where an official solution exists, add explanatory value[\s\S]*alongside a complete derivation or proof/u,
    );
    assert.match(
      procedure,
      /compare each rendered question and subpart against the issued page/u,
    );
    const environments = Array.from(
      template.matchAll(/\\(begin|end)\{(question|solution)\}/gu),
      ([, boundary, environment]) => [boundary, environment],
    );
    assert.deepEqual(environments, [
      ["begin", "question"],
      ["end", "question"],
      ["begin", "solution"],
      ["end", "solution"],
    ]);
    const question = template.slice(
      template.indexOf("\\begin{question}"),
      template.indexOf("\\end{question}"),
    );
    assert.match(question, /Complete verbatim question and every subpart/u);
    assert.match(
      template,
      /Method and intuition[\s\S]*Full course-rigorous derivation or proof[\s\S]*State the answer to each part/u,
    );
  });

  it("fires only when the Owner invokes it, in every harness it is installed into", async () => {
    const [skill, openai] = await Promise.all([
      readFile("skills/learn/SKILL.md", "utf8"),
      readFile("skills/learn/agents/openai.yaml", "utf8"),
    ]);

    assert.match(skill, /^disable-model-invocation: true$/mu);
    assert.match(openai, /^ {2}allow_implicit_invocation: false$/mu);
  });
});
