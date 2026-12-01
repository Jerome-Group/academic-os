import { encodeCanonicalJson } from "../controls/canonical-json.js";
import { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const command = "plan-native-artifacts";
const usage =
  "Usage: academic-os migration plan-native-artifacts --input <private-json> --source-sha256 <digest> --destination-sha256 <digest> [--json]";

export async function runMigrationPlanNativeArtifactsCommand(
  arguments_: string[],
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    valueFlags: ["--input", "--source-sha256", "--destination-sha256"],
    booleanFlags: ["--json"],
    usage,
  });
  const path = values.get("--input");
  const sourceSha256 = values.get("--source-sha256");
  const destinationSha256 = values.get("--destination-sha256");
  const digest = /^[a-f0-9]{64}$/u;
  if (
    path === undefined ||
    sourceSha256 === undefined ||
    !digest.test(sourceSha256) ||
    destinationSha256 === undefined ||
    !digest.test(destinationSha256)
  )
    throw new OperationalError("invalid-arguments", usage);
  const bytes = await readMigrationPacketBytes(path).catch(() => undefined);
  const report = bytes
    ? compileNativeArtifactPlan(bytes, { sourceSha256, destinationSha256 })
    : { schemaVersion: 1, outcome: "refused", code: "unreadable-input" };
  process.stdout.write(
    Buffer.concat([encodeCanonicalJson(report), Buffer.from("\n")]),
  );
  if (report.outcome === "refused") process.exitCode = 2;
}
