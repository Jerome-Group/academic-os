import { constants } from "node:fs";
import { access, mkdir, realpath, writeFile } from "node:fs/promises";
import {
  basename,
  delimiter,
  isAbsolute,
  join,
  relative,
  sep,
} from "node:path";
import { observePortableLatex } from "../compilation/portable-latex.js";
import type {
  Check,
  CheckResult,
  LogicalFile,
  ToolRecipe,
} from "../controls/generated/module-verification-1.js";
import { readLatexAuthority } from "./latex-authority.js";
import type { VerificationModule } from "./module.js";
import {
  observeBoundLatexCommand,
  verifyExecutable,
} from "./observe-latex-command.js";
import {
  binding,
  bytes,
  jsonFile,
  logicalFile,
  malformed,
  requireBinding,
} from "./packets.js";
import { readVerificationInput } from "./read-input.js";

export async function executeLatexCheck(input: {
  module: VerificationModule;
  check: Extract<Check, { kind: "build" }>;
  recipe: Extract<ToolRecipe, { kind: "latex-portable/1" }>;
  scratch: string;
}): Promise<{
  result: CheckResult;
  evidence: LogicalFile[];
  commands: number;
}> {
  const { module, check, recipe, scratch } = input;
  const prefix = "checks/" + Buffer.from(check.id).toString("base64url");
  const commands: Awaited<ReturnType<typeof observeBoundLatexCommand>>[] = [];
  const evidence: LogicalFile[] = [];
  let failed = false;
  try {
    const source = module.observation(check.artifact.id);
    if (
      source?.reference.kind !== "artifact" ||
      source.origin.kind !== "direct"
    )
      malformed(
        "The TeX build requires one exact direct artifact observation.",
      );
    const trusted = readLatexAuthority(recipe);
    await verifyToolPath(trusted);
    await validateResources(trusted.resources);
    const root = join(scratch, "document");
    await mkdir(root, { mode: 0o700 });
    const filename = basename(source.file.path);
    if (!filename.endsWith(".tex"))
      malformed("The fixed TeX recipe requires a .tex artifact.");
    const sourcePath = join(root, filename);
    await writeFile(sourcePath, bytes(source.file.content), {
      mode: 0o600,
      flag: "wx",
    });
    const deadline = performance.now() + 30_000;
    const observed = await observePortableLatex({
      root,
      filename,
      toolPath: trusted.toolPath,
      readRecorder: readVerificationInput,
      async command(command) {
        const executable = trusted.tools.get(command.tool);
        if (!executable) malformed("An unregistered executable was requested.");
        const outcome = await observeBoundLatexCommand(
          command,
          executable,
          deadline,
        );
        commands.push(outcome);
        if (outcome.executableChanged)
          throw new Error(outcome.executableChanged);
        if (outcome.overflow)
          throw new Error("A fixed TeX command exceeded its output limit.");
        if (outcome.signal)
          throw new Error(`A fixed TeX command exited on ${outcome.signal}.`);
        const stdout = Buffer.from(bytes(outcome.stdout)).toString("utf8");
        const stderr = Buffer.from(bytes(outcome.stderr)).toString("utf8");
        if (outcome.exitCode !== 0)
          throw Object.assign(new Error("A fixed TeX command did not pass."), {
            code: outcome.exitCode,
            stdout,
            stderr,
          });
        return stdout;
      },
    });
    const resources = [];
    for (const path of observed.inputs) {
      const suffix = relative(root, path);
      if (
        suffix !== ".." &&
        !suffix.startsWith(".." + sep) &&
        !isAbsolute(suffix)
      )
        continue;
      const expected = trusted.resources.get(path);
      if (!expected)
        malformed("The TeX recorder opened an unregistered external resource.");
      resources.push({ path, binding: expected });
    }
    await verifyToolPath(trusted);
    await validateResources(trusted.resources);
    requireBinding(
      "staged TeX source",
      source.file.content,
      binding(await readVerificationInput(sourcePath)),
      "stale-input",
    );
    const pdf = await readVerificationInput(
      join(root, filename.replace(/\.tex$/u, ".pdf")),
    );
    if (Buffer.from(pdf.subarray(0, 5)).toString("ascii") !== "%PDF-")
      malformed("The fixed recipe did not emit a PDF header.");
    evidence.push(
      logicalFile(prefix + "-pdf.pdf", pdf),
      logicalFile(prefix + "-recorder.fls", observed.recorder),
      jsonFile(prefix + "-resources.json", {
        recipe,
        source: binding(bytes(source.file.content)),
        resources,
      }),
    );
  } catch (error) {
    failed = true;
    evidence.push(
      jsonFile(prefix + "-failure.json", {
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }
  evidence.push(jsonFile(prefix + "-commands.json", commands));
  const records = evidence.map(({ content }) => ({
    byteLength: content.byteLength,
    byteSha256: content.byteSha256,
  }));
  const [first, ...remaining] = records;
  if (!first) malformed("The TeX check did not retain a result.");
  const result: CheckResult = failed
    ? {
        kind: "failed",
        check: check.id,
        reason: "build-failed",
        evidence: [first, ...remaining],
      }
    : {
        kind: "observed",
        check: check.id,
        claim: "build-executed",
        evidence: [first, ...remaining],
      };
  return {
    result,
    evidence,
    commands: commands.filter(({ pid }) => pid !== null).length,
  };
}

async function validateResources(
  resources: Map<string, { byteLength: number; byteSha256: string }>,
) {
  for (const [path, expected] of resources) {
    if ((await realpath(path)) !== path)
      malformed("A fixed TeX resource path changed.");
    requireBinding(
      "fixed TeX resource",
      expected,
      binding(await readVerificationInput(path)),
      "stale-input",
    );
  }
}

async function verifyToolPath(
  authority: ReturnType<typeof readLatexAuthority>,
) {
  for (const [name, fixed] of authority.tools) {
    let first: string | undefined;
    for (const directory of authority.toolPath.split(delimiter)) {
      const path = join(directory, name);
      try {
        await access(path, constants.X_OK);
        first = path;
        break;
      } catch (error) {
        if (
          !(
            error instanceof Error &&
            "code" in error &&
            (error.code === "ENOENT" || error.code === "EACCES")
          )
        )
          throw error;
      }
    }
    if (first !== fixed.invocationPath)
      malformed("The fixed TeX PATH resolves a different executable.");
    await verifyExecutable(fixed);
  }
}
