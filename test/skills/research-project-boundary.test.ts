import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";

const skillPath = "skills/research-project/SKILL.md";
const manifestPath = "skills/research-project/agents/openai.yaml";
const finderPath = "scripts/find-candidates.zsh";
const execFileAsync = promisify(execFile);

async function readSkillText(): Promise<string> {
  const parts = await Promise.all([
    readFile(skillPath, "utf8"),
    readFile(manifestPath, "utf8"),
  ]);
  return parts.join("\n");
}

describe("the research-project skill", () => {
  it("fires only when the Owner invokes it", async () => {
    const [skill, manifest] = await Promise.all([
      readFile(skillPath, "utf8"),
      readFile(manifestPath, "utf8"),
    ]);

    assert.match(skill, /^disable-model-invocation: true$/mu);
    assert.match(manifest, /^ {2}allow_implicit_invocation: false$/mu);
  });

  it("documents the bundled finder, Drive mounts and canonical Research root", async () => {
    const text = await readSkillText();

    assert.ok(text.includes(finderPath));
    const description = text.match(/^description: (.+)$/mu)?.[1];
    assert.ok(description);
    assert.ok(description.includes(`${finderPath}" --learning-chat`));
    assert.match(description, /same first call/u);
    assert.match(description, /--exercise-chat/u);
    assert.match(text, /Library\/CloudStorage\/GoogleDrive-/u);
    assert.match(text, /\/Volumes\/\*/u);
    assert.match(text, /Modules\/Research/u);
    assert.doesNotMatch(text, /academic-os\.config\.json/u);
  });

  it("runs the copied finder on either mount family and deduplicates resolved aliases", {
    skip: process.platform !== "darwin",
  }, async (t) => {
    const fixture = await mkdtemp(join(tmpdir(), "research-project-skill-"));
    t.after(() => rm(fixture, { recursive: true, force: true }));
    const installed = join(fixture, "copied research skill");
    await cp("skills/research-project", installed, { recursive: true });
    const discover = (cloud: string, volumes: string) =>
      execFileAsync(join(installed, finderPath), [cloud, volumes], {
        cwd: fixture,
        env: { HOME: fixture, PATH: "", TMPDIR: fixture },
      });
    const cloudRoot = join(fixture, "cloud");
    const volumesRoot = join(fixture, "volumes");
    const project = join(
      cloudRoot,
      "GoogleDrive-owner",
      "My Drive",
      "Modules",
      "Research",
      "Project One",
    );
    const definition = join(
      project,
      "00 Project Admin",
      "10 Project Definition.yaml",
    );
    const volumeResearch = join(
      volumesRoot,
      "Disk",
      "My Drive",
      "Modules",
      "Research",
    );

    await mkdir(join(project, "00 Project Admin"), { recursive: true });
    await writeFile(definition, "project:\n  key: project-one\n", "utf8");
    await mkdir(volumeResearch, { recursive: true });
    await symlink(project, join(volumeResearch, "Project One"));

    assert.equal((await discover(cloudRoot, volumesRoot)).stdout, "");

    await writeFile(
      join(project, "00 Project Admin", "10 Project Definition.json"),
      '{"contract_version":4}',
    );
    await rm(definition);

    const expected = `${await realpath(project)}\n`;
    assert.equal((await discover(cloudRoot, volumesRoot)).stdout, expected);
    assert.equal(
      (await discover(cloudRoot, join(fixture, "missing"))).stdout,
      expected,
    );
    assert.equal(
      (await discover(join(fixture, "missing"), volumesRoot)).stdout,
      expected,
    );
  });

  it("selects only an exact copied local Research route and refuses broken or ambiguous candidates", {
    skip: process.platform !== "darwin",
  }, async (t) => {
    const fixture = await mkdtemp(join(tmpdir(), "local-research-skill-"));
    t.after(() => rm(fixture, { recursive: true, force: true }));
    const installed = join(fixture, "copied research skill");
    await cp("skills/research-project", installed, { recursive: true });
    const finder = join(installed, finderPath);
    const cloud = join(fixture, "cloud");
    const volumes = join(fixture, "volumes");
    const first = join(
      cloud,
      "GoogleDrive-test/My Drive/Modules/Research/Example Notes",
    );
    const second = join(
      volumes,
      "Test/My Drive/Modules/Research/Example_Notes",
    );
    const router = "AGENTS.md";
    const instructions = "AGENT_INSTRUCTIONS.md";
    const makeRouter = async (root: string) => {
      await mkdir(root, { recursive: true });
      await writeFile(join(root, router), "Read `AGENT_INSTRUCTIONS.md`.\n");
      await writeFile(join(root, instructions), "# Example Notes\n");
    };
    const named = (identity: string) =>
      execFileAsync(finder, ["--local", identity, cloud, volumes], {
        cwd: first,
      });
    const current = () =>
      execFileAsync(finder, ["--current", cloud, volumes], { cwd: first });
    await makeRouter(first);
    assert.equal((await execFileAsync(finder, [cloud, volumes])).stdout, "");
    assert.equal((await named("Example")).stdout, "");
    assert.equal(
      (await named("  EXAMPLE-notes  ")).stdout.trim(),
      await realpath(first),
    );

    await makeRouter(second);
    const expectedLocal = `local\n${await realpath(first)}\n`;
    assert.equal((await current()).stdout, expectedLocal);
    const chat = await execFileAsync(
      finder,
      ["--learning-chat", cloud, volumes],
      {
        cwd: first,
      },
    );
    assert.equal(chat.stdout, expectedLocal);
    await assert.rejects(
      named("Example Notes"),
      /Ambiguous local Research identity/u,
    );
    await rm(second, { recursive: true });
    await symlink(first, second);
    await assert.rejects(
      named("Example Notes"),
      /No ordinary local Research router/u,
    );
    await rm(second);

    const canonical = join(
      first,
      "00 Project Admin/10 Project Definition.json",
    );
    await mkdir(dirname(canonical));
    await assert.rejects(
      named("Example Notes"),
      /No ordinary local Research router/u,
    );
    await writeFile(canonical, "{invalid");
    await assert.rejects(current(), /No ordinary current Research router/u);
    assert.equal((await named("Example Notes")).stdout, "");
    assert.equal(
      (await execFileAsync(finder, [cloud, volumes])).stdout.trim(),
      await realpath(first),
    );
    await rm(dirname(canonical), { recursive: true });

    await rm(join(first, instructions));
    await symlink(join(first, router), join(first, instructions));
    await assert.rejects(
      named("Example Notes"),
      /No ordinary local Research router/u,
    );
    await assert.rejects(current(), /No ordinary current Research router/u);
  });

  it("selects only the current standard Research root and refuses linked controls", {
    skip: process.platform !== "darwin",
  }, async (t) => {
    const fixture = await mkdtemp(join(tmpdir(), "current-research-skill-"));
    t.after(() => rm(fixture, { recursive: true, force: true }));
    const installed = join(fixture, "copied research skill");
    await cp("skills/research-project", installed, { recursive: true });
    const cloud = join(fixture, "cloud");
    const volumes = join(fixture, "volumes");
    const research = join(volumes, "Disk/My Drive/Modules/Research");
    const project = join(research, "Synthetic Project");
    const controls = {
      "AGENTS.md": "# Standard router",
      "00 Project Admin/10 Project Definition.json":
        '{"contract_version":4,"project":{"key":"synthetic-project"}}',
      "00 Project Admin/00 Project Profile.md": "# Synthetic Project",
    };
    for (const [relative, content] of Object.entries(controls)) {
      const destination = join(project, relative);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
    const unrelated = join(fixture, "Same Controls");
    await cp(project, unrelated, { recursive: true });
    const current = (cwd: string) =>
      execFileAsync(
        join(installed, finderPath),
        ["--current", cloud, volumes],
        {
          cwd,
          env: { HOME: fixture, PATH: "", TMPDIR: fixture },
        },
      );

    const finder = join(installed, finderPath);
    const selection = await execFileAsync(finder, [cloud, volumes], {
      cwd: unrelated,
    });
    const selectedRoot = selection.stdout.trimEnd();
    assert.equal(selectedRoot, await realpath(project));
    assert.equal(
      (await current(selectedRoot)).stdout,
      `standard\n${selectedRoot}\n`,
    );
    for (const cwd of [
      research,
      unrelated,
      join(project, "00 Project Admin"),
    ]) {
      assert.equal((await current(cwd)).stdout, "");
    }

    await mkdir(join(project, "00 Module Admin"));
    await assert.rejects(current(selectedRoot), { code: 2 });
    await rm(join(project, "00 Module Admin"), { recursive: true });

    for (const [relative, content] of Object.entries(controls)) {
      const control = join(project, relative);
      await rm(control);
      await symlink(join(unrelated, relative), control);
      await assert.rejects(
        current(project),
        /No ordinary current Research router/u,
      );
      await rm(control);
      await writeFile(control, content);
    }
    const admin = join(project, "00 Project Admin");
    await rm(admin, { recursive: true });
    await symlink(join(unrelated, "00 Project Admin"), admin);
    await assert.rejects(
      current(project),
      /No ordinary current Research router/u,
    );
  });

  it("batches standard chat controls and preserves customized routing and procedures", {
    skip: process.platform !== "darwin",
  }, async (t) => {
    const fixture = await realpath(
      await mkdtemp(join(tmpdir(), "research-chat-")),
    );
    t.after(() => rm(fixture, { recursive: true, force: true }));
    const installed = join(fixture, "copied research skill");
    await cp("skills/research-project", installed, { recursive: true });
    const cloud = join(fixture, "cloud");
    const volumes = join(fixture, "volumes");
    const name = "Synthetic Project";
    const root = join(volumes, "Disk/My Drive/Modules/Research", name);
    const router = "AGENTS.md";
    const profile = "00 Project Admin/00 Project Profile.md";
    const definition = "00 Project Admin/10 Project Definition.json";
    const procedure = "docs/20 Research Procedure.md";
    const preferences = "60 Templates/preferences.md";
    const templates = "seed-templates/research-project";
    const definitionText = (
      await readFile(
        join(templates, "00 Project Admin/10 Project Definition.template.json"),
        "utf8",
      )
    ).replaceAll("{{PROJECT_NAME}}", name);
    const files = new Map([
      [
        router,
        (
          await readFile(join(templates, "AGENTS.template.md"), "utf8")
        ).replaceAll("{{PROJECT_NAME}}", name),
      ],
      [profile, "# Synthetic Project — Local Profile\n"],
      [definition, definitionText],
      [
        procedure,
        await readFile(
          join(templates, "docs/20 Research Procedure.template.md"),
          "utf8",
        ),
      ],
      [preferences, "# Locally evidenced preferences\n"],
    ]);
    for (const [path, text] of files) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), text);
    }
    const find = (mode: string) =>
      execFileAsync(
        join(installed, finderPath),
        [`--${mode}-chat`, cloud, volumes],
        {
          cwd: root,
          env: { HOME: fixture, PATH: "", TMPDIR: fixture },
        },
      );
    const packet = async (mode: string) => {
      const { stdout } = await find(mode);
      const [route, folder, data, end] = stdout.split("\n");
      assert.equal(route, "standard");
      assert.equal(folder, root);
      assert.equal(end, "");
      assert.ok(data);
      const result = JSON.parse(data);
      assert.equal(result.schemaVersion, 1);
      assert.equal(result.route, mode);
      return result.controls;
    };

    const originalProcedure = files.get(procedure) ?? "";
    const [beforeExercises, exercisesAndLater] =
      originalProcedure.split("\n## Exercises\n");
    assert.ok(exercisesAndLater);
    const learning = await packet("learning");
    assert.deepEqual(learning.router, { path: router, stock: true });
    assert.deepEqual(learning.profile, {
      path: profile,
      text: files.get(profile),
    });
    assert.deepEqual(learning.definition, {
      path: definition,
      text: files.get(definition),
    });
    assert.deepEqual(learning.preferences, {
      path: preferences,
      text: files.get(preferences),
    });
    assert.deepEqual(learning.procedure, {
      path: procedure,
      scope: "learning",
      text: beforeExercises,
    });
    const exercise = await packet("exercise");
    assert.equal(exercise.preferences, undefined);
    assert.deepEqual(exercise.procedure, {
      path: procedure,
      scope: "exercise",
      text:
        originalProcedure.split("\n## Learning\n")[0] +
        "\n## Exercises\n" +
        exercisesAndLater.split("\n## Session closeout\n")[0],
    });

    for (const scope of [learning, exercise]) {
      assert.match(
        scope.procedure.text,
        /If the Owner requests hints or independent practice/u,
      );
      assert.match(scope.procedure.text, /grade lifts the limit/u);
      assert.match(scope.procedure.text, /attempt independent from keys/u);
      assert.doesNotMatch(scope.procedure.text, /^## Session closeout$/mu);
    }

    const editedProcedure =
      originalProcedure +
      "\n## Local teaching instruction\nAlways use the stated convention.\n";
    await writeFile(join(root, procedure), editedProcedure);
    assert.deepEqual((await packet("exercise")).procedure, {
      path: procedure,
      text: editedProcedure,
    });

    const editedRouter =
      files.get(router) +
      "\n## Local grading route\nRead the grading protocol.\n";
    await writeFile(join(root, router), editedRouter);
    await rm(join(root, procedure));
    assert.deepEqual(await packet("exercise"), {
      router: { path: router, text: editedRouter },
      profile: { path: profile, text: files.get(profile) },
      definition: { path: definition, text: files.get(definition) },
    });

    for (const [invalidDefinition, reason, mode] of [
      ["{", /invalid Research Definition.*JSON/u, "learning"],
      [
        '{"contract_version":4}',
        /invalid Research Definition.*lacks/u,
        "exercise",
      ],
      [
        definitionText.replace(name, "Different Project"),
        /Research Definition.*folder.*current/u,
        "learning",
      ],
      [
        definitionText.replace(
          '"contract_version": 4',
          '"contract_version": 5, "contract_version": 4',
        ),
        /invalid Research Definition.*Duplicate object key/u,
        "exercise",
      ],
    ] as const) {
      await writeFile(join(root, definition), invalidDefinition);
      await assert.rejects(find(mode), (error: Error & { stdout?: string }) => {
        assert.match(error.message, reason);
        assert.equal(error.stdout, "");
        return true;
      });
    }

    await writeFile(join(root, profile), Buffer.from([0xff]));
    await assert.rejects(
      find("learning"),
      /invalid Research Definition.*Duplicate object key/u,
    );
    await writeFile(join(root, profile), files.get(profile) ?? "");
    await writeFile(join(root, definition), definitionText);
    assert.equal((await packet("exercise")).router.text, editedRouter);

    await writeFile(join(root, router), files.get(router) ?? "");
    await assert.rejects(find("exercise"), /Missing Research lesson control/u);
    await symlink(join(root, preferences), join(root, procedure));
    await assert.rejects(find("exercise"), /ordinary control|regular file/u);
  });

  it("documents canonical identity fields and the invocation separator", async () => {
    const text = await readSkillText();

    for (const identity of ["folder", "key", "title"]) {
      assert.ok(text.includes(`\`project.${identity}\``));
    }
    assert.match(text, /genuinely different/u);
    assert.match(text, /before the first standalone `--`/u);
    assert.match(text, /honor an explicit project selection/u);
    assert.match(text, /Treat ordinary instructions/u);
    assert.match(text, /cannot be read or parsed/u);
  });

  it("links the canonical controls and delegates route authority to the live router", async () => {
    const text = await readFile(skillPath, "utf8");

    for (const control of [
      "AGENTS.md",
      "00 Project Admin/00 Project Profile.md",
      "00 Project Admin/10 Project Definition.json",
    ]) {
      assert.ok(text.includes(`\`${control}\``), control);
    }

    assert.match(
      text,
      /live `AGENTS\.md` or its verified local instruction file/u,
    );
    assert.match(text, /required procedure and controls before acting/u);
    assert.match(
      text,
      /Read the relevant prior record and established\s+result/u,
    );
    assert.doesNotMatch(
      text,
      /Meeting cycle, Sources|(?:CLAUDE|CONTEXT)\.md|docs\/adr/iu,
    );
  });

  it("keeps generic discovery free of project metadata and compiler invocations", async () => {
    const text = await readSkillText();

    assert.doesNotMatch(
      text,
      /^(?:project|profile):|^ {2}(?:key|folder|title):/mu,
    );
    assert.doesNotMatch(text, /latexmk|-auxdir|-outdir/u);
  });
});
