import { stageTextbookRegister } from "../migration/stage-textbook-register.js";
import { resolveRecordModule } from "../mounted/resolve-record-module.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration stage-textbook --root <module-root> --stage-dir <private-directory> --source-sha256 <preview-sha256> --candidate-sha256 <preview-sha256> [--json]";

export async function runMigrationStageTextbookCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "stage-textbook",
    valueFlags: [
      "--root",
      "--stage-dir",
      "--source-sha256",
      "--candidate-sha256",
    ],
    booleanFlags: ["--json"],
    usage,
  });
  const source = values.get("--root");
  const stage = values.get("--stage-dir");
  const sourceSha256 = values.get("--source-sha256");
  const candidateSha256 = values.get("--candidate-sha256");
  if (
    source === undefined ||
    stage === undefined ||
    sourceSha256 === undefined ||
    candidateSha256 === undefined ||
    ![sourceSha256, candidateSha256].every((value) =>
      /^[0-9a-f]{64}$/u.test(value),
    )
  )
    throw new OperationalError("invalid-arguments", usage);
  const receipt = await stageTextbookRegister({
    ...(await resolveRecordModule(source)),
    stage,
    sourceSha256,
    candidateSha256,
  });
  process.stdout.write(
    json
      ? `${JSON.stringify(receipt, null, 2)}\n`
      : `${receipt.module}: Textbook Register staged (${receipt.candidateSha256})\n`,
  );
}
