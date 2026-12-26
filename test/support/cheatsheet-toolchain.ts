import assert from "node:assert/strict";
import { resolve } from "node:path";
import { runBoundedProcess } from "../../src/bounded-process.js";
import {
  cheatsheetExecutablePath,
  cheatsheetExecutables,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";
import { enableQualityLatex } from "./latex-startup.js";

function unavailable(reason: string): string {
  assert.notEqual(process.env.ACADEMIC_OS_REQUIRE_TEST_TEX, "1", reason);
  return reason;
}

export async function cheatsheetToolchainSkip(): Promise<string | false> {
  const selected = { ACADEMIC_OS_TOOL_PATH: cheatsheetExecutablePath() };
  const tools = cheatsheetExecutables.map((name) => ({
    name,
    path: findCheatsheetExecutable(name, selected),
  }));
  const missing = tools.find(({ path }) => path === undefined);
  if (missing)
    return unavailable(`Required executable ${missing.name} is unavailable.`);
  if (!(await enableQualityLatex()))
    return unavailable(
      "TeX/Poppler startup check failed for latexmk or pdftoppm.",
    );

  for (const { name, path } of tools) {
    if (name === "latexmk" || name === "pdftoppm") continue;
    assert.ok(path);
    const result = await runBoundedProcess({
      executable: resolve(path),
      args: [name === "kpsewhich" ? "--version" : "-v"],
      cwd: process.cwd(),
      env: process.env,
      timeoutMs: 10_000,
    }).catch((error: NodeJS.ErrnoException) => {
      if (["ENOENT", "EACCES", "ENOEXEC"].includes(error.code ?? ""))
        return undefined;
      throw error;
    });
    if (result?.code !== 0)
      return unavailable(
        `TeX/Poppler startup check failed for ${name} (${result?.signal ?? result?.code ?? "unavailable"}).`,
      );
  }
  return false;
}
