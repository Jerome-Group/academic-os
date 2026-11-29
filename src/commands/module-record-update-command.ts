import { updateSelectedRecord } from "../migration/update-selected-record.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runModuleRecordUpdateCommand(
  arguments_: string[],
  json: boolean,
) {
  const command = arguments_[0];
  const usage =
    "Usage: academic-os module records <preview|apply> --config <path> --semester <key> --module <code> --role <definition|source-map|textbook-register> --candidate <path> --expected-selector-sha256 <digest> --candidate-sha256 <digest> [--json]";
  if (command !== "preview" && command !== "apply")
    throw new OperationalError("invalid-arguments", usage);
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--role",
      "--candidate",
      "--expected-selector-sha256",
      "--candidate-sha256",
    ],
    booleanFlags: ["--json"],
    usage,
  });
  const configPath = values.get("--config"),
    semester = values.get("--semester"),
    module = values.get("--module"),
    role = values.get("--role"),
    candidatePath = values.get("--candidate"),
    expectedSelectorSha256 = values.get("--expected-selector-sha256"),
    candidateSha256 = values.get("--candidate-sha256");
  if (
    configPath === undefined ||
    semester === undefined ||
    module === undefined ||
    candidatePath === undefined ||
    expectedSelectorSha256 === undefined ||
    candidateSha256 === undefined ||
    (role !== "definition" &&
      role !== "source-map" &&
      role !== "textbook-register")
  )
    throw new OperationalError("invalid-arguments", usage);
  const report = await updateSelectedRecord(
    {
      configPath,
      semester,
      module,
      role,
      candidatePath,
      expectedSelectorSha256,
      candidateSha256,
    },
    command === "apply",
  );
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${module}: ${report.outcome}\n`,
  );
}
