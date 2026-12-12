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
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, it } from "node:test";

const run = promisify(execFile);
const skillPath = "skills/cheatsheet/SKILL.md";
const manifestPath = "skills/cheatsheet/agents/openai.yaml";
const finderPath = "skills/cheatsheet/scripts/find-candidates.zsh";
const toolPath = "skills/cheatsheet/scripts/cheatsheet-tool.mjs";
const examplePath = "skills/cheatsheet/references/manifest-example.json";
const procedurePath = "seed-templates/docs/40 Cheatsheet Procedure.template.md";

describe("the cheatsheet router skill", () => {
  it("is user-invoked and delegates conduct to the pinned procedure", async () => {
    const [skill, manifest] = await Promise.all([
      readFile(skillPath, "utf8"),
      readFile(manifestPath, "utf8"),
    ]);
    assert.match(skill, /disable-model-invocation: true/u);
    assert.match(manifest, /allow_implicit_invocation: false/u);
    assert.match(skill, /docs\/40 Cheatsheet Procedure\.md/u);
    assert.doesNotMatch(
      skill,
      /10 Module Definition\.yaml|40 Source Map\.yaml/u,
    );
    assert.match(skill, /create.*revise.*audit.*verify.*package-review/su);
    assert.doesNotMatch(skill, /latexmk|coverage\.csv|body-size floor/u);
  });

  it("routes creation and revision through scoped preparation and existing-release checks through the manifest", async () => {
    const [skill, procedure] = await Promise.all([
      readFile(skillPath, "utf8"),
      readFile(procedurePath, "utf8"),
    ]);
    assert.match(
      skill,
      /For create or revise, start at \*\*Resolve assessment context and enumerate sources\*\*\. Use the bundled\s+`prepare` report/u,
    );
    assert.match(
      skill,
      /For audit, verify or package-review, start with the existing release manifest/u,
    );
    assert.doesNotMatch(
      `${skill}\n${procedure}`,
      /module (?:inspect|validate)|migration read-records/u,
    );
    assert.match(
      procedure,
      /## 1\. Resolve assessment context and enumerate sources\s+Run the bundled `prepare --module-root <root> --module-code MODULE_CODE --assessment <name>`\.\s+Use its control paths and digests/u,
    );
  });

  it("ships an executable helper runtime and its manifest shape", async () => {
    const [{ stdout }, example] = await Promise.all([
      run(toolPath, ["schema"]),
      readFile(examplePath, "utf8"),
    ]);
    const schema = JSON.parse(stdout);
    assert.ok(schema.runtime.requiredExecutables.includes("pdftohtml"));
    assert.deepEqual(schema.commands.verify, [
      "--module-root",
      "--manifest",
      "--evidence-directory",
      "--template",
    ]);
    assert.equal(schema.measurements.schemaVersion, 2);
    assert.equal(
      schema.manifest.releaseReview.passedReviewDigestKey,
      "reviewed_pdf_sha256",
    );
    assert.deepEqual(schema.commands["package-review"], [
      "--module-root",
      "--manifest",
      "--destination",
      "--template",
    ]);
    const parsed = JSON.parse(example);
    assert.equal(parsed.schema_version, 1);
    assert.deepEqual(parsed.release.review, { status: "unreviewed" });
  });

  it("refuses unknown and duplicate arguments with structured failure", async () => {
    for (const flags of [
      ["--typo", "value"],
      ["--module-root", "a", "--module-root", "b"],
    ]) {
      await assert.rejects(
        run(toolPath, ["audit", ...flags]),
        (error: unknown) => {
          const result = error as { code: number; stdout: string };
          assert.equal(result.code, 1);
          assert.equal(JSON.parse(result.stdout).status, "failed");
          return true;
        },
      );
    }
  });

  it("finds a procedure-bearing module once across resolved mount aliases", {
    skip: process.platform !== "darwin",
  }, async () => {
    const fixture = await mkdtemp(join(tmpdir(), "cheatsheet-skill-"));
    try {
      const cloud = join(fixture, "cloud");
      const volumes = join(fixture, "volumes");
      const module = join(
        cloud,
        "GoogleDrive-test/My Drive/Modules/Y2S1/MH2500",
      );
      await mkdir(join(module, "docs"), { recursive: true });
      await writeFile(
        join(module, "docs/40 Cheatsheet Procedure.md"),
        "procedure",
      );
      await mkdir(join(volumes, "Disk/My Drive/Modules/Y2S1"), {
        recursive: true,
      });
      await symlink(module, join(volumes, "Disk/My Drive/Modules/Y2S1/MH2500"));
      const admin = join(module, "00 Module Admin");
      await mkdir(admin);
      await writeFile(join(admin, "10 Module Definition.json"), "{}");
      const { stdout } = await run(finderPath, ["MH2500", cloud, volumes]);
      assert.deepEqual(stdout.trim().split("\n"), [await realpath(module)]);
      const local = await run(resolve(finderPath), [], { cwd: admin });
      assert.equal(local.stdout.trim(), await realpath(module));
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  });
});

it("copied finder requires the direct Definition file", {
  skip: process.platform !== "darwin",
}, async () => {
  const root = await mkdtemp(
    join(tmpdir(), "cheatsheet-definition-discovery-"),
  );
  try {
    const installed = join(root, "installed");
    await cp("skills/cheatsheet", installed, { recursive: true });
    const module = join(
      root,
      "cloud/GoogleDrive-test/My Drive/Modules/Y2S1/MH2500",
    );
    const admin = join(module, "00 Module Admin");
    await mkdir(admin, { recursive: true });
    await mkdir(join(module, "docs"));
    await writeFile(
      join(module, "docs/40 Cheatsheet Procedure.md"),
      "procedure",
    );
    const finder = join(installed, "scripts/find-candidates.zsh");
    const args = ["MH2500", join(root, "cloud"), join(root, "volumes")];
    for (const obsolete of [
      "01 Module Records.json",
      "00 Module.json",
      "10 Module Definition.yaml",
    ]) {
      await writeFile(join(admin, obsolete), "{}");
    }
    assert.equal((await run(finder, [], { cwd: admin })).stdout, "");
    assert.equal((await run(finder, args)).stdout, "");

    await writeFile(join(admin, "10 Module Definition.json"), "{}");
    const expected = await realpath(module);
    assert.equal(
      (await run(finder, [], { cwd: admin })).stdout.trim(),
      expected,
    );
    assert.equal((await run(finder, args)).stdout.trim(), expected);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
