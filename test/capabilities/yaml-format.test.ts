import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const formatter = fileURLToPath(
  new URL("../../../scripts/format-yaml.mjs", import.meta.url),
);
const editable =
  "# Keep this note\r\nlevels:\r\n    10: [ one, two ]\r\n    2: 9007199254740993\r\n";
const formatted =
  "# Keep this note\nlevels:\n  10: [one, two]\n  2: 9007199254740993\n";

test("the YAML formatter checks, writes and converges in a disposable Git tree", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "academic-os-yaml-format-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root }).status, 0);
  const run = (mode: "--check" | "--write") =>
    spawnSync(process.execPath, [formatter, mode], {
      cwd: root,
      encoding: "utf8",
    });

  const data = join(root, "a-data.yaml");
  const ignored = join(root, "private.yaml");
  const inherited = join(root, ".github/workflows/conformance.yml");
  const workflow = "on:\n  push:\n    branches: [main]\n";
  await mkdir(join(root, ".github/workflows"), { recursive: true });
  await writeFile(inherited, workflow);
  await writeFile(data, editable);
  await writeFile(ignored, editable);
  await writeFile(join(root, ".gitignore"), "private.yaml\n");

  const drift = run("--check");
  assert.equal(drift.status, 1);
  assert.match(drift.stderr, /a-data\.yaml/u);
  assert.equal(await readFile(data, "utf8"), editable);

  const malformed = join(root, "z-broken.yml");
  await writeFile(malformed, "state: first\nstate: second\n");
  const refused = run("--write");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /z-broken\.yml/u);
  assert.equal(await readFile(data, "utf8"), editable);
  await rm(malformed);

  const inheritedDrift = workflow.replace("[main]", "[ main ]");
  await writeFile(inherited, inheritedDrift);
  const inheritedRefused = run("--write");
  assert.equal(inheritedRefused.status, 1);
  assert.match(inheritedRefused.stderr, /organisation workflow/u);
  assert.equal(await readFile(inherited, "utf8"), inheritedDrift);
  assert.equal(await readFile(data, "utf8"), editable);
  await writeFile(inherited, workflow);

  const write = run("--write");
  assert.equal(write.status, 0, write.stderr);
  assert.equal(await readFile(data, "utf8"), formatted);
  assert.equal(await readFile(ignored, "utf8"), editable);
  assert.equal(await readFile(inherited, "utf8"), workflow);
  assert.equal(run("--check").status, 0);
  assert.equal(run("--write").status, 0);
  assert.equal(await readFile(data, "utf8"), formatted);
});
