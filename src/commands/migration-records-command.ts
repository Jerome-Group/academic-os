import { lstat, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  moduleRecordPreviewPaths,
  planModuleJsonRecords,
} from "../migration/module-records.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration records --root <module-root> [--json]";

export async function runMigrationRecordsCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "records",
    valueFlags: ["--root"],
    booleanFlags: ["--json"],
    usage,
  });
  const input = values.get("--root");
  if (input === undefined)
    throw new OperationalError("invalid-arguments", usage);
  const requested = resolve(input);
  const metadata = await lstat(requested);
  const root = await realpath(requested);
  const module = basename(root);
  if (!metadata.isDirectory() || !/^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(module))
    throw new OperationalError(
      "invalid-target",
      "Use an ordinary Module directory with its module code as the basename.",
    );
  const plan = planModuleJsonRecords({
    module,
    files: await observeControlFiles(root, moduleRecordPreviewPaths),
  });
  if (json) process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  else {
    process.stdout.write(`${plan.module}: ${plan.outcome}\n`);
    for (const record of plan.records)
      process.stdout.write(
        `${record.kind}: ${record.outcome}${record.outcome === "refused" ? ` (${record.code})` : ""}\n`,
      );
  }
  if (plan.outcome === "refused") process.exitCode = 2;
}
