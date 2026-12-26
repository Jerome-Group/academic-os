#!/usr/bin/env node
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBoundedProcess } from "../src/bounded-process.ts";

const templateGroups = [
  {
    label: "module",
    source: "seed-templates/70 Learning/templates",
    exclude: new Set([
      "chatgpt-logo.tex",
      "mathematics-cheatsheet-preamble.tex",
      "preamble.tex",
    ]),
  },
  {
    label: "research-project",
    source: "seed-templates/research-project/60 Templates",
    exclude: new Set(["preamble.tex"]),
  },
];
const seededName = (name) => name.replace(".template.", ".");
const compileTimeoutMs = 90_000;
const failures = [];
const retainedWorkspaces = [];

for (const group of templateGroups) {
  const workspace = await mkdtemp(
    join(tmpdir(), `seed-templates-${group.label}-`),
  );
  await cp(group.source, workspace, { recursive: true });
  for (const name of await readdir(workspace)) {
    await rename(join(workspace, name), join(workspace, seededName(name)));
  }
  if (group.label === "research-project") {
    for (const name of await readdir(workspace)) {
      const path = join(workspace, name);
      const body = await readFile(path, "utf8");
      await writeFile(
        path,
        body.replaceAll("{{PROJECT_NAME}}", "Example Project"),
        "utf8",
      );
    }
  }
  const documents = (await readdir(workspace))
    .filter((name) => name.endsWith(".tex") && !group.exclude.has(name))
    .sort();
  let groupFailed = false;
  for (const document of documents) {
    let diagnostics = "";
    try {
      const result = await runBoundedProcess({
        executable: "latexmk",
        args: [
          "-norc",
          "-pdf",
          "-interaction=nonstopmode",
          "-halt-on-error",
          "-no-shell-escape",
          "-outdir=build",
          document,
        ],
        cwd: workspace,
        env: process.env,
        timeoutMs: compileTimeoutMs,
        onOutput(chunk) {
          diagnostics = (diagnostics + chunk.toString()).slice(-64 * 1024);
        },
      });
      if (result.timedOut)
        throw new Error(`latexmk timed out after ${compileTimeoutMs} ms.`);
      if (result.code !== 0)
        throw new Error(`latexmk failed (${result.signal ?? result.code}).`);
      console.log(`ok    ${group.label}/${document}`);
    } catch (error) {
      groupFailed = true;
      failures.push(`${group.label}/${document}`);
      const failure = `${error.message}\n${diagnostics}`;
      await writeFile(
        join(workspace, `${document}.compile.log`),
        failure,
        "utf8",
      );
      console.log(`FAIL  ${group.label}/${document}\n${failure}`);
    }
  }
  if (groupFailed) {
    retainedWorkspaces.push(workspace);
  } else {
    await rm(workspace, { recursive: true });
  }
}

if (failures.length > 0) {
  console.error(
    `\n${failures.length} templates did not compile. Logs: ${retainedWorkspaces.join(", ")}`,
  );
  process.exitCode = 1;
} else {
  console.log(`\nAll LaTeX seed templates compiled.`);
}
