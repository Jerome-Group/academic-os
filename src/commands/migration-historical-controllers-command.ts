import {
  currentPublicationRelease,
  maximumPublicationFileBytes,
} from "../controls-publication/index.js";
import { encodeCanonicalJson, sha256 } from "../controls/canonical-json.js";
import {
  historicalProjectionRefusal,
  projectHistoricalControllers,
} from "../migration/historical-controller-projection.js";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const command = "project-historical-controllers";
const usage = `Usage: academic-os migration ${command} --input <private-json> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> [--json]`;

export async function runMigrationHistoricalControllersCommand(
  arguments_: string[],
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    usage,
    valueFlags: [
      "--input",
      "--input-sha256",
      "--release-sha256",
      "--acceptance-sha256",
    ],
    booleanFlags: ["--json"],
  });
  const path = values.get("--input");
  const packetSha256 = values.get("--input-sha256");
  const releaseSha256 = values.get("--release-sha256");
  const expectedAcceptanceSha256 = values.get("--acceptance-sha256");
  const digest = /^[a-f0-9]{64}$/u;
  if (
    !path ||
    !packetSha256 ||
    !releaseSha256 ||
    !expectedAcceptanceSha256 ||
    !digest.test(packetSha256) ||
    !digest.test(releaseSha256) ||
    !digest.test(expectedAcceptanceSha256)
  )
    throw new OperationalError("invalid-arguments", usage);
  const packetBytes = await readMigrationPacketBytes(path).catch(
    () => undefined,
  );
  let report: ReturnType<typeof projectHistoricalControllers> =
    historicalProjectionRefusal("archive-packet-mismatch");
  if (packetBytes && sha256(packetBytes) === packetSha256) {
    const release = await currentPublicationRelease().catch(() => undefined);
    report =
      release === releaseSha256
        ? projectHistoricalControllers({
            packetBytes,
            releaseSha256,
            expectedAcceptanceSha256,
          })
        : historicalProjectionRefusal("projection-release-mismatch");
  }
  if (report.outcome === "projected") {
    const current = await readMigrationPacketBytes(path).catch(() => undefined);
    if (!current || sha256(current) !== packetSha256)
      report = historicalProjectionRefusal("archive-packet-changed");
  }
  let output = encodeCanonicalJson(report);
  if (output.byteLength + 1 > maximumPublicationFileBytes) {
    report = historicalProjectionRefusal("projection-output-too-large");
    output = encodeCanonicalJson(report);
  }
  process.stdout.write(Buffer.concat([output, Buffer.from("\n")]));
  if (report.outcome === "refused") process.exitCode = 2;
}
