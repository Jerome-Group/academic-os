import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

import { runBoundedProcess } from "../../src/bounded-process.js";
import {
  cheatsheetExecutablePath,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";

const script = fileURLToPath(import.meta.url);
const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export async function createLatexStartupFixture() {
  const required = process.env.ACADEMIC_OS_REQUIRE_TEST_TEX === "1";
  const toolPath = cheatsheetExecutablePath();
  const selectedTools = { ACADEMIC_OS_TOOL_PATH: toolPath };
  const latexmk = findCheatsheetExecutable("latexmk", selectedTools);
  const pdftoppm = findCheatsheetExecutable("pdftoppm", selectedTools);
  if (latexmk === undefined || pdftoppm === undefined) {
    assert.ok(
      !required,
      `Required ${latexmk === undefined ? "latexmk" : "pdftoppm"} executable is unavailable.`,
    );
    return undefined;
  }
  const root = await mkdtemp(join(tmpdir(), "latex-startup-"));
  const home = join(root, "home");
  const bin = join(root, "bin");
  const violation = join(root, "missing-norc");
  const path = [bin, toolPath].filter(Boolean).join(delimiter);
  const overrides = {
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    TEXMFHOME: join(home, "texmf"),
    TEXMFCONFIG: join(home, "texmf-config"),
    TEXMFVAR: join(home, "texmf-var"),
    PATH: [
      ...new Set([
        bin,
        ...toolPath.split(delimiter),
        ...(process.env.PATH ?? "").split(delimiter),
      ]),
    ]
      .filter(Boolean)
      .join(delimiter),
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
    for (const [executable, args] of [
      [latexmk, ["-norc", "-version"]],
      [pdftoppm, ["-v"]],
    ] as const) {
      const failure = await runBoundedProcess({
        executable: resolve(executable),
        args: [...args],
        cwd: process.cwd(),
        env,
        timeoutMs: 10_000,
      }).then(
        ({ code, signal }) => (code === 0 ? undefined : (signal ?? code)),
        (error: NodeJS.ErrnoException) => {
          if (["ENOENT", "EACCES", "ENOEXEC"].includes(error.code ?? ""))
            return error.code;
          throw error;
        },
      );
      assertClean();
      if (failure !== undefined) {
        assert.ok(
          !required,
          `Required version check failed for ${executable} (${failure}).`,
        );
        await rm(root, { recursive: true, force: true });
        return undefined;
      }
    }
    // The portable compiler sets its own HOME. Observe its actual argv too.
    await writeFile(
      join(bin, "latexmk"),
      `#!/bin/sh
if [ "$1" != "-norc" ]; then
  printf '%s\\n' "$@" >> ${shellQuote(violation)}
  printf '%s\\n' 'latexmk invocation did not start with -norc' >&2
  exit 65
fi
exec ${shellQuote(process.execPath)} ${shellQuote(script)} ${shellQuote(resolve(latexmk))} "$@"
`,
      { mode: 0o700 },
    );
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
