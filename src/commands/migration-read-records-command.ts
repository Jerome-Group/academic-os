import { readMountedRecordReport } from "../mounted/read-mounted-record-selection.js";
import { resolveRecordModule } from "../mounted/resolve-record-module.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration read-records --root <module-root> [--json]";

export async function runMigrationReadRecordsCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "read-records",
    valueFlags: ["--root"],
    booleanFlags: ["--json"],
    usage,
  });
  const input = values.get("--root");
  if (input === undefined)
    throw new OperationalError("invalid-arguments", usage);
  const { root, module } = await resolveRecordModule(input);
  const outcome = await readMountedRecordReport(root, module);
  process.stdout.write(
    json
      ? `${JSON.stringify(outcome, null, 2)}\n`
      : `${module}: ${outcome.outcome}\n`,
  );
}
