import { retireModuleYaml } from "../migration/retire-module-yaml.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runModuleRecordRetireYamlCommand(
  arguments_: string[],
  json: boolean,
) {
  const usage =
    "Usage: academic-os module records retire-yaml --config <path> --semester <key> --module <code> --backup-root <absolute-independent-directory> <--stage|--apply --plan-sha256 <digest>> [--json]";
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "retire-yaml",
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--backup-root",
      "--plan-sha256",
    ],
    booleanFlags: ["--stage", "--apply", "--json"],
    usage,
  });
  const configPath = values.get("--config"),
    semester = values.get("--semester"),
    module = values.get("--module"),
    backupRoot = values.get("--backup-root"),
    planSha256 = values.get("--plan-sha256");
  if (
    !configPath ||
    !semester ||
    !module ||
    !backupRoot ||
    flags.has("--stage") === flags.has("--apply") ||
    (flags.has("--apply") && !planSha256) ||
    (flags.has("--stage") && planSha256)
  )
    throw new OperationalError("invalid-arguments", usage);
  const report = await retireModuleYaml(
    {
      configPath,
      semester,
      module,
      backupRoot,
      ...(planSha256 ? { planSha256 } : {}),
    },
    flags.has("--apply"),
  );
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${module}: ${report.outcome}\n`,
  );
}
