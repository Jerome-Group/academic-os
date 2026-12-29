import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const target = "skills/assessment/scripts/assessment.mjs";
const { outputFiles } = await build({
  stdin: {
    contents:
      'import {runAssessmentCommand} from "./src/commands/assessment-command.ts"; await runAssessmentCommand(process.argv.slice(2));',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  minify: true,
  legalComments: "eof",
  write: false,
});
const generated = outputFiles[0].text;
if (process.argv.includes("--check")) {
  if (generated !== (await readFile(target, "utf8")))
    throw new Error(
      "Regenerate the installed assessment helper with npm run learn-runtime:build.",
    );
} else await writeFile(target, generated);
