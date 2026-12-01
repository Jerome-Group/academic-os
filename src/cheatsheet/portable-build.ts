import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { observePortableLatex } from "../compilation/portable-latex.js";
import {
  cheatsheetExecutablePath,
  requireCheatsheetExecutable,
} from "./toolchain.js";

const run = promisify(execFile);

export async function compilePortableSource(
  root: string,
  filename: string,
): Promise<number> {
  const evidence = await observePortableLatex({
    root,
    filename,
    toolPath: cheatsheetExecutablePath(),
    command: async ({ tool, args, cwd, env }) =>
      (
        await run(requireCheatsheetExecutable(tool), args, {
          cwd,
          env,
          encoding: "utf8",
          maxBuffer: 16 * 1024 * 1024,
        })
      ).stdout,
  });
  return evidence.inputs.length;
}
