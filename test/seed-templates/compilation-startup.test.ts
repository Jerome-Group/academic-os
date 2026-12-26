import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { it } from "node:test";
import { runBoundedProcess } from "../../src/bounded-process.js";
import {
  createJourneyEvidenceRoot,
  journeyFailureLabel,
  journeyReceiptLabel,
  journeyReceiptName,
  requireJourneyEvidenceRoot,
} from "../../src/capabilities/teaching-journey-evidence.js";
import {
  cheatsheetExecutablePath,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";
import { createLatexStartupFixture } from "../support/latex-startup.js";

const toolPath = cheatsheetExecutablePath();
const latexmk = findCheatsheetExecutable("latexmk", {
  ACADEMIC_OS_TOOL_PATH: toolPath,
});
const seedPath = [toolPath, process.env.PATH].filter(Boolean).join(delimiter);
const latexAvailable =
  latexmk !== undefined &&
  spawnSync(resolve(latexmk), ["-norc", "-version"], {
    env: { ...process.env, PATH: seedPath },
    timeout: 10_000,
  }).status === 0;
const compiler = resolve("scripts/compile-seed-templates.mjs");
const journey = resolve("scripts/synthetic-cheatsheet-journey.mjs");

const seedGroups = [
  ["module", "seed-templates/70 Learning/templates"],
  ["research-project", "seed-templates/research-project/60 Templates"],
] as const;

async function writeTemplates(root: string, filename: string): Promise<void> {
  for (const [, directory] of seedGroups) {
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(
      join(root, directory, filename),
      String.raw`\documentclass{article}\begin{document}Synthetic template.\end{document}`,
    );
  }
}

async function compileTemplates(root: string, home: string, temporary: string) {
  const log = join(root, "compiler.log");
  const result = await runBoundedProcess({
    executable: process.execPath,
    args: [compiler],
    cwd: root,
    env: { ...process.env, HOME: home, PATH: seedPath, TMPDIR: temporary },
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
  await writeTemplates(root, "example.template.tex");
  const result = await compileTemplates(root, home, temporary);
  assert.equal(existsSync(join(home, "startup-executed")), false, result.log);
  assert.equal(result.code, 0, `${result.log}\n${result.output}`);
  for (const [group] of seedGroups) {
    assert.ok(result.output.includes(`ok    ${group}/example.tex`), result.log);
  }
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
  await writeTemplates(root, "&example.template.tex");
  const result = await compileTemplates(root, home, temporary);
  assert.equal(result.code, 1, `${result.log}\n${result.output}`);
  assert.match(result.output, /2 templates did not compile/u, result.log);
  const diagnostic = /Latexmk: Filename '&example\.tex' contains initial '&'/u;
  const workspaces = await readdir(temporary);
  for (const [group] of seedGroups) {
    assert.ok(
      result.output.includes(`FAIL  ${group}/&example.tex`),
      result.log,
    );
    const workspace = workspaces.find((name) =>
      name.startsWith(`seed-templates-${group}-`),
    );
    assert.ok(workspace, `Missing retained ${group} workspace`);
    const retained = await readFile(
      join(temporary, workspace, "&example.tex.compile.log"),
      "utf8",
    );
    assert.match(retained, diagnostic, result.log);
  }
  assert.match(result.output, diagnostic, result.log);
  await rm(root, { recursive: true, force: true });
});

it("runs the synthetic cheatsheet journey without executing host startup files", async (t) => {
  const fixture = await createLatexStartupFixture();
  if (fixture === undefined) {
    t.skip("TeX/Poppler version check unavailable");
    return;
  }
  const root =
    process.env.ACADEMIC_OS_TEST_JOURNEY_ROOT ||
    (await createJourneyEvidenceRoot());
  await requireJourneyEvidenceRoot(root);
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
    const receiptPath = join(root, journeyReceiptName);
    await writeFile(receiptPath, stdout, { flag: "wx", mode: 0o600 });
    t.diagnostic(`${journeyReceiptLabel}${receiptPath}`);
  } catch (error) {
    t.diagnostic(`${journeyFailureLabel}${log}`);
    throw error;
  }
  await fixture.cleanup();
});
