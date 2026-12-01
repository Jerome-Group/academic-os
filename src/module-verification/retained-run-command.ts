import { parseArgumentTokens } from "../commands/argument-tokens.js";
import { malformed, verificationProblem } from "./packets.js";
import { inspectRetainedCandidateReadiness } from "./retained-candidate-readiness.js";
import { inspectRetainedReviewContexts } from "./retained-review-contexts.js";
import { inspectRetainedRun } from "./retained-run-proof.js";

const usage =
  "Usage: node dist/src/module-verification/retained-run-command.js --run-directory <path> --claim <sha256> --proof <sha256> [--review-contexts | --candidate-readiness]";

try {
  const { values, flags } = parseArgumentTokens({
    arguments: ["retained-run", ...process.argv.slice(2)],
    command: "retained-run",
    valueFlags: ["--run-directory", "--claim", "--proof"],
    booleanFlags: ["--review-contexts", "--candidate-readiness"],
    usage,
  });
  const directory = values.get("--run-directory");
  const claimSha256 = values.get("--claim");
  const proofSha256 = values.get("--proof");
  if (
    !directory ||
    !claimSha256 ||
    !proofSha256 ||
    !/^[a-f0-9]{64}$/u.test(claimSha256) ||
    !/^[a-f0-9]{64}$/u.test(proofSha256)
  )
    malformed(usage);
  if (flags.size > 1) malformed(usage);
  const inspect = flags.has("--candidate-readiness")
    ? inspectRetainedCandidateReadiness
    : flags.has("--review-contexts")
      ? inspectRetainedReviewContexts
      : inspectRetainedRun;
  const report = await inspect({
    directory,
    claimSha256,
    proofSha256,
  });
  process.stdout.write(JSON.stringify(report) + "\n");
  if (
    report.kind === "review-contexts-unmet" ||
    report.kind === "unmet" ||
    report.kind === "refused"
  )
    process.exitCode = 2;
} catch (error) {
  process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
  process.exitCode = 2;
}
