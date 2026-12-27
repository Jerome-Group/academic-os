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
    assert.equal((await current()).stdout, `local\n${await realpath(first)}\n`);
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
    for (const cwd of [
      research,
      unrelated,
      join(project, "00 Project Admin"),
    ]) {
      assert.equal((await current(cwd)).stdout, "");
      assert.equal(
        (await current(selectedRoot)).stdout,
        `standard\n${selectedRoot}\n`,
      );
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
