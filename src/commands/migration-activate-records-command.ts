import {
  applyModuleRecords,
  stageModuleRecords,
} from "../migration/activate-module-records.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runMigrationActivateRecordsCommand(
  arguments_: string[],
  json: boolean,
) {
  const command = arguments_[0];
  if (command !== "stage-records" && command !== "apply-records")
    throw new OperationalError(
      "invalid-arguments",
      "Expected a record activation command.",
    );
  const usage = `Usage: academic-os migration ${command} --config <path> --semester <key> --module <code>${command === "apply-records" ? " --plan-sha256 <digest>" : ""} [--json]`;
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      ...(command === "apply-records" ? ["--plan-sha256"] : []),
    ],
    booleanFlags: ["--json"],
    usage,
  });
  const configPath = values.get("--config"),
    semester = values.get("--semester"),
    module = values.get("--module"),
    planSha256 = values.get("--plan-sha256");
  if (
    configPath === undefined ||
    semester === undefined ||
    module === undefined ||
    (command === "apply-records" && planSha256 === undefined)
  )
    throw new OperationalError("invalid-arguments", usage);
  const input = { configPath, semester, module };
  const report =
    command === "stage-records"
      ? await stageModuleRecords(input)
      : await applyModuleRecords({ ...input, planSha256: planSha256 ?? "" });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${report.module}: ${report.outcome}\n`,
  );
}
