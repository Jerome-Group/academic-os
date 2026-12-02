import { previewModuleContext } from "../migration/preview-module-context.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const configuredFlags = ["--config", "--semester", "--module", "--candidate"];
const archiveFlags = [
  "--archive-input",
  "--input-sha256",
  "--release-sha256",
  "--acceptance-sha256",
  "--context-proposal-sha256",
];
const usage =
  "Usage: academic-os migration preview-context --config <path> --semester <key> --module <code> [--candidate <file> [--records]] [--json]\n" +
  "       academic-os migration preview-context --archive-input <packet> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> --context-proposal-sha256 <digest> [--json]";

export async function runMigrationPreviewContextCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "preview-context",
    valueFlags: [...configuredFlags, ...archiveFlags],
    booleanFlags: ["--json", "--records"],
    usage,
  });
  if (archiveFlags.some((flag) => values.has(flag))) {
    const { historicalDigest, runGuardedHistoricalProjection } = await import(
      "./guarded-historical-projection.js"
    );
    function exactDigest(value: string | undefined): value is string {
      return value !== undefined && historicalDigest.test(value);
    }
    const path = values.get("--archive-input");
    const packetSha256 = values.get("--input-sha256");
    const releaseSha256 = values.get("--release-sha256");
    const expectedAcceptanceSha256 = values.get("--acceptance-sha256");
    const expectedProposalSha256 = values.get("--context-proposal-sha256");
    if (
      !path ||
      configuredFlags.some((flag) => values.has(flag)) ||
      flags.has("--records") ||
      !exactDigest(packetSha256) ||
      !exactDigest(releaseSha256) ||
      !exactDigest(expectedAcceptanceSha256) ||
      !exactDigest(expectedProposalSha256)
    )
      throw new OperationalError("invalid-arguments", usage);
    const { qualifyHistoricalContext } = await import(
      "../migration/context-review/qualify-historical-context.js"
    );
    return runGuardedHistoricalProjection({
      path,
      packetSha256,
      releaseSha256,
      project: (packetBytes) =>
        qualifyHistoricalContext({
          packetBytes,
          releaseSha256,
          expectedAcceptanceSha256,
          expectedProposalSha256,
        }),
    });
  }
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
  const records = flags.has("--records");
  if (records && candidatePath === undefined)
    throw new OperationalError("invalid-arguments", usage);
  const report =
    candidatePath === undefined
      ? await previewModuleContext(input)
      : records
        ? await (
            await import(
              "../migration/context-review/propose-context-records.js"
            )
          ).proposeContextRecords({ ...input, candidatePath })
        : await (
            await import("../migration/context-review/review-module-context.js")
          ).reviewModuleContext({ ...input, candidatePath });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : report.outcome === "refused"
        ? `${module}: refused (${report.code})\n`
        : "proposalSha256" in report
          ? `${module}: ${report.outcome} ${report.proposalSha256} (unadmitted)\n`
          : "candidateSha256" in report
            ? `${module}: ${report.outcome} ${report.candidateSha256} (unadmitted)\n`
            : `${module}: ${report.outcome} ${report.planSha256}\n`,
  );
  if (report.outcome === "refused") process.exitCode = 2;
}
