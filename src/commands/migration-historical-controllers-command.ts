import { projectHistoricalArchiveEvidence } from "../migration/historical-archive-evidence-join.js";
import { projectHistoricalControllers } from "../migration/historical-controller-projection.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";
import {
  historicalDigest,
  historicalProjectionFlags,
  projectWithGoverningPin,
  runGuardedHistoricalProjection,
} from "./guarded-historical-projection.js";

const command = "project-historical-controllers";
const usage = `Usage: academic-os migration ${command} --input <private-json> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> [--governing-pin-sha256 <digest>] [--json]`;

export async function runMigrationHistoricalControllersCommand(
  arguments_: string[],
) {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command,
    usage,
    valueFlags: [...historicalProjectionFlags, "--governing-pin-sha256"],
    booleanFlags: ["--json"],
  });
  const path = values.get("--input");
  const packetSha256 = values.get("--input-sha256");
  const releaseSha256 = values.get("--release-sha256");
  const expectedAcceptanceSha256 = values.get("--acceptance-sha256");
  const governingPinSha256 = values.get("--governing-pin-sha256");
  if (
    !path ||
    !packetSha256 ||
    !releaseSha256 ||
    !expectedAcceptanceSha256 ||
    !historicalDigest.test(packetSha256) ||
    !historicalDigest.test(releaseSha256) ||
    !historicalDigest.test(expectedAcceptanceSha256) ||
    (governingPinSha256 !== undefined &&
      !historicalDigest.test(governingPinSha256))
  )
    throw new OperationalError("invalid-arguments", usage);
  await runGuardedHistoricalProjection({
    path,
    packetSha256,
    releaseSha256,
    project: (packetBytes) => {
      const projection = {
        packetBytes,
        releaseSha256,
        expectedAcceptanceSha256,
      };
      return governingPinSha256 === undefined
        ? projectHistoricalControllers(projection)
        : projectWithGoverningPin(governingPinSha256, () =>
            projectHistoricalArchiveEvidence({
              ...projection,
              governingPinSha256,
            }),
          );
    },
  });
}
