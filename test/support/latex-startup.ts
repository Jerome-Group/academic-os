import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { runBoundedProcess } from "../../src/bounded-process.js";
import { findCheatsheetExecutable } from "../../src/cheatsheet/toolchain.js";

const run = promisify(execFile);
const script = fileURLToPath(import.meta.url);
const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export async function createLatexStartupFixture() {
  const toolPath = process.env.ACADEMIC_OS_TOOL_PATH ?? process.env.PATH ?? "";
  const latexmk = findCheatsheetExecutable("latexmk", {
    ACADEMIC_OS_TOOL_PATH: toolPath,
  });
  if (latexmk === undefined) {
    assert.notEqual(
      process.env.ACADEMIC_OS_REQUIRE_TEST_TEX,
      "1",
      "Required latexmk executable is unavailable.",
    );
    return undefined;
  }

  const pdftoppm = findCheatsheetExecutable("pdftoppm", {
    ACADEMIC_OS_TOOL_PATH: toolPath,
  });
  assert.ok(pdftoppm, "Required pdftoppm executable is unavailable.");
  const root = await mkdtemp(join(tmpdir(), "latex-startup-"));
  const home = join(root, "home");
  const bin = join(root, "bin");
  const violation = join(root, "missing-norc");
  const path = [bin, toolPath, process.env.PATH]
    .filter(Boolean)
    .join(delimiter);
  const overrides = {
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    TEXMFHOME: join(home, "texmf"),
    TEXMFCONFIG: join(home, "texmf-config"),
    TEXMFVAR: join(home, "texmf-var"),
    PATH: [path, process.env.PATH].filter(Boolean).join(delimiter),
    ACADEMIC_OS_TOOL_PATH: path,
  };
  const env = { ...process.env, ...overrides };
  const assertClean = () => {
    assert.equal(
      existsSync(join(home, "startup-executed")),
      false,
      `Hostile latexmk startup file executed: ${home}`,
    );
    assert.equal(
      existsSync(violation),
      false,
      `latexmk invocation did not start with -norc: ${violation}`,
    );
  };
  try {
    await Promise.all([mkdir(home), mkdir(bin)]);
    await writeFile(
      join(home, ".latexmkrc"),
      'open(my $out, ">", "$ENV{HOME}/startup-executed") or die $!; close($out); die "quality-startup-sentinel\\n";\n',
    );
    // The portable compiler sets its own HOME. Observe its actual argv too.
    await writeFile(
      join(bin, "latexmk"),
      `#!/bin/sh
if [ "$1" != "-norc" ]; then
  printf '%s\\n' "$@" >> ${shellQuote(violation)}
  printf '%s\\n' 'latexmk invocation did not start with -norc' >&2
  exit 65
fi
exec ${shellQuote(process.execPath)} ${shellQuote(script)} ${shellQuote(latexmk)} "$@"
`,
      { mode: 0o700 },
    );
    await run("latexmk", ["-norc", "-version"], { env, timeout: 10_000 });
    await run(pdftoppm, ["-v"], { env, timeout: 10_000 });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
  return {
    env,
    overrides,
    assertClean,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

export async function enableQualityLatex(): Promise<boolean> {
  const fixture = await createLatexStartupFixture();
  if (fixture === undefined) return false;

  const previousEnv = { ...process.env };
  Object.assign(process.env, fixture.overrides);
  after(async () => {
    for (const key of Object.keys(fixture.overrides)) {
      const original = previousEnv[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    fixture.assertClean();
    await fixture.cleanup();
  });
  return true;
}

if (process.argv[1] === script) {
  const [executable, ...args] = process.argv.slice(2);
  assert.ok(executable);
  const outcome = await runBoundedProcess({
    executable,
    args,
    cwd: process.cwd(),
    env: process.env,
    timeoutMs: 90_000,
    onOutput: (chunk, channel) => {
      process[channel].write(chunk);
    },
  });
  if (outcome.signal !== null)
    console.error(
      `latexmk terminated with ${outcome.signal} in ${process.cwd()}`,
    );
  process.exitCode = outcome.code ?? 1;
}
