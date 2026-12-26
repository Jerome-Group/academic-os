import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { runBoundedProcess } from "../../src/bounded-process.js";
import { sha256Bytes } from "../../src/checksum.js";
import { createLatexStartupFixture } from "../support/latex-startup.js";

const latexAvailable =
  spawnSync("latexmk", ["-norc", "-version"], {
    timeout: 10_000,
  }).status === 0;
const compiler = resolve("scripts/compile-seed-templates.mjs");
const journey = resolve("scripts/synthetic-cheatsheet-journey.mjs");

async function writeTemplates(root: string, body: string): Promise<void> {
  for (const directory of [
    "seed-templates/70 Learning/templates",
    "seed-templates/research-project/60 Templates",
  ]) {
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, "example.template.tex"), body);
  }
}

async function compileTemplates(root: string, home: string, temporary: string) {
  const log = join(root, "compiler.log");
  const result = await runBoundedProcess({
    executable: process.execPath,
    args: [compiler],
    cwd: root,
    env: { ...process.env, HOME: home, TMPDIR: temporary },
    timeoutMs: 120_000,
    log,
  });
  return { ...result, output: await readFile(log, "utf8"), log };
}

it("compiles seed templates without executing host startup files", {
  skip: !latexAvailable,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "seed-template-startup-"));
  const home = join(root, "home");
  const temporary = join(root, "temporary");
  await Promise.all([mkdir(home), mkdir(temporary)]);
  await writeFile(
    join(home, ".latexmkrc"),
    'open(my $out, ">", "$ENV{HOME}/startup-executed") or die $!; close($out); die "quality-startup-sentinel\\n";\n',
  );
  await writeTemplates(
    root,
    String.raw`\documentclass{article}\begin{document}Synthetic template.\end{document}`,
  );
  const result = await compileTemplates(root, home, temporary);
  assert.equal(existsSync(join(home, "startup-executed")), false, result.log);
  assert.equal(result.code, 0, `${result.log}\n${result.output}`);
  assert.match(result.output, /All LaTeX seed templates compiled/u, result.log);
  await rm(root, { recursive: true, force: true });
});

it("reports latexmk stderr when a seed template fails compilation", {
  skip: !latexAvailable,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "seed-template-diagnostic-"));
  const home = join(root, "home");
  const temporary = join(root, "temporary");
  await Promise.all([mkdir(home), mkdir(temporary)]);
  await writeTemplates(
    root,
    String.raw`\documentclass{article}\begin{document}Synthetic template.\end{document}`,
  );
  for (const directory of [
    "seed-templates/70 Learning/templates",
    "seed-templates/research-project/60 Templates",
  ]) {
    await rename(
      join(root, directory, "example.template.tex"),
      join(root, directory, "&example.template.tex"),
    );
  }
  const result = await compileTemplates(root, home, temporary);
  assert.equal(result.code, 1, `${result.log}\n${result.output}`);
  assert.match(
    result.output,
    /Latexmk: Filename '&example\.tex' contains initial '&'/u,
    result.log,
  );
  await rm(root, { recursive: true, force: true });
});

it("runs the synthetic cheatsheet journey without executing host startup files", async (t) => {
  const fixture = await createLatexStartupFixture();
  if (fixture === undefined) {
    t.skip("latexmk unavailable");
    return;
  }
  const root = await mkdtemp(join(tmpdir(), "synthetic-journey-startup-"));
  const log = join(root, "journey.log");
  let stdout = "";
  try {
    const result = await runBoundedProcess({
      executable: process.execPath,
      args: [journey],
      cwd: process.cwd(),
      env: {
        ...fixture.env,
        TMPDIR: root,
        TMP: root,
        TEMP: root,
        SQLITE_TMPDIR: root,
      },
      timeoutMs: 180_000,
      log,
      onOutput: (chunk, channel) => {
        if (channel === "stdout") {
          stdout += chunk.toString();
          assert.ok(
            stdout.length < 256 * 1024,
            `Oversized journey receipt: ${log}`,
          );
        }
      },
    });
    fixture.assertClean();
    assert.equal(
      result.code,
      0,
      `Synthetic journey failed (${result.signal ?? result.code}). Logs: ${log}`,
    );
    const receipt = JSON.parse(stdout);
    assert.equal(receipt.status, "passed", log);
    assert.ok(receipt.workspace.startsWith(`${root}/`), log);
    const preview = await readFile(join(receipt.workspace, "preview.png"));
    assert.equal(
      preview.subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
      log,
    );
    const personal = join(
      receipt.workspace,
      "Modules/Y2S1/MH2100/10 Learning Materials/30 Personal Notes",
    );
    for (const [mode, evidence] of [
      ["open-book", receipt.layoutProfiles.openBook],
      ["dense", receipt.layoutProfiles.dense],
    ]) {
      const pdf = await readFile(
        join(personal, `Synthetic ${mode} layout.pdf`),
      );
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-", log);
      assert.equal(sha256Bytes(pdf), evidence.pdfSha256, log);
    }
    const receiptPath = join(root, "journey.json");
    await writeFile(receiptPath, stdout, { flag: "wx", mode: 0o600 });
    console.log(`Synthetic cheatsheet journey evidence: ${receiptPath}`);
  } catch (error) {
    console.error(`Synthetic cheatsheet journey evidence: ${log}`);
    throw error;
  }
  await fixture.cleanup();
});
