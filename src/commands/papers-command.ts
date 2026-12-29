import { loadLocalConfig } from "../config/index.js";
import { reason } from "../imports/targets.js";
import { OperationalError } from "../operational-error.js";
import { runPapers } from "../papers/run.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export const papersUsage = [
  "papers status --config <path> [--json]",
  "papers refresh --config <path> [--apply [--mirror-only]] [--json]",
  "papers file --config <path> [--apply] [--json]",
];
export async function runPapersCommand(args: string[]) {
  const usage = papersUsage.join("\n");
  const action = args[0];
  if (action !== "refresh" && action !== "file" && action !== "status")
    throw new OperationalError("invalid-arguments", usage);
  const { values, flags } = parseArgumentTokens({
    arguments: args,
    command: action,
    valueFlags: ["--config"],
    booleanFlags: ["--json", "--apply", "--mirror-only"],
    usage,
  });
  const path = values.get("--config");
  const apply = flags.has("--apply"),
    mirrorOnly = flags.has("--mirror-only");
  if (
    !path ||
    (apply && action === "status") ||
    (mirrorOnly && (!apply || action !== "refresh"))
  )
    throw new OperationalError("invalid-arguments", usage);
  const config = await loadLocalConfig(path);
  if (!("papers" in config) || !config.papers)
    throw new OperationalError(
      "invalid-config",
      "Configure papers in a local or academic configuration.",
    );
  try {
    const report = await runPapers(config, action, apply, mirrorOnly);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if ("outcome" in report && report.outcome !== "ready")
      process.exitCode = report.outcome === "failed" ? 2 : 3;
  } catch (error) {
    throw new OperationalError("operational-failure", reason(error));
  }
}
