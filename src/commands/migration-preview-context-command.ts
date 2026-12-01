import { previewModuleContext } from "../migration/preview-module-context.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration preview-context --config <path> --semester <key> --module <code> [--candidate <file>] [--json]";

export async function runMigrationPreviewContextCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "preview-context",
    valueFlags: ["--config", "--semester", "--module", "--candidate"],
    booleanFlags: ["--json"],
    usage,
  });
  const configPath = values.get("--config");
  const semester = values.get("--semester");
  const module = values.get("--module");
  if (
    configPath === undefined ||
    semester === undefined ||
    module === undefined
  )
    throw new OperationalError("invalid-arguments", usage);
  const input = { configPath, semester, module };
  const candidatePath = values.get("--candidate");
  const report =
    candidatePath === undefined
      ? await previewModuleContext(input)
      : await (
          await import("../migration/context-review/review-module-context.js")
        ).reviewModuleContext({ ...input, candidatePath });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : report.outcome === "refused"
        ? `${module}: refused (${report.code})\n`
        : "candidateSha256" in report
          ? `${module}: ${report.outcome} ${report.candidateSha256} (unadmitted)\n`
          : `${module}: ${report.outcome} ${report.planSha256}\n`,
  );
  if (report.outcome === "refused") process.exitCode = 2;
}
