import {
  moduleRecordPreviewPaths,
  planModuleJsonRecords,
} from "../migration/module-records.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { resolveRecordModule } from "../mounted/resolve-record-module.js";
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
  const { root, module } = await resolveRecordModule(input);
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
