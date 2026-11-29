import { completeLearningWorkspace } from "../migration/complete-learning-workspace.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runModuleWorkspaceCommand(
  arguments_: string[],
  json: boolean,
) {
  const command = arguments_[0];
  const usage =
    "Usage: academic-os module workspace <stage|apply> --config <path> --semester <key> --module <code> [--plan-sha256 <digest>] [--json]";
  if (command !== "stage" && command !== "apply")
    throw new OperationalError("invalid-arguments", usage);
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    valueFlags: ["--config", "--semester", "--module", "--plan-sha256"],
    booleanFlags: ["--json"],
    usage,
  });
  const configPath = values.get("--config"),
    semester = values.get("--semester"),
    module = values.get("--module"),
    digest = values.get("--plan-sha256");
  if (
    configPath === undefined ||
    semester === undefined ||
    module === undefined ||
    (command === "apply" ? digest === undefined : digest !== undefined)
  )
    throw new OperationalError("invalid-arguments", usage);
  const report = await completeLearningWorkspace(
    { configPath, semester, module },
    digest,
  );
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${module}: ${report.outcome}\n`,
  );
}
