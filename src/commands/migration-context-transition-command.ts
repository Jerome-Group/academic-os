import { checkContextTransition } from "../migration/context-review/check-context-transition.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration check-context-transition --config <path> --semester <key> --module <code> --candidate <file> --plan <file> --destination-root <private-module-root> [--json]";

export async function runMigrationContextTransitionCommand(
  args: string[],
  json: boolean,
) {
  const { values } = parseArgumentTokens({
    arguments: args,
    command: "check-context-transition",
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--candidate",
      "--plan",
      "--destination-root",
    ],
    booleanFlags: ["--json"],
    usage,
  });
  const configPath = values.get("--config");
  const semester = values.get("--semester");
  const module = values.get("--module");
  const candidatePath = values.get("--candidate");
  const planPath = values.get("--plan");
  const destinationRoot = values.get("--destination-root");
  if (
    configPath === undefined ||
    semester === undefined ||
    module === undefined ||
    candidatePath === undefined ||
    planPath === undefined ||
    destinationRoot === undefined
  )
    throw new OperationalError("invalid-arguments", usage);
  const report = await checkContextTransition({
    configPath,
    semester,
    module,
    candidatePath,
    planPath,
    destinationRoot,
  });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : report.outcome === "refused"
        ? `${module}: refused (${report.code})\n`
        : `${module}: checked ${report.planSha256} (unadmitted)\n`,
  );
  if (report.outcome === "refused") process.exitCode = 2;
}
