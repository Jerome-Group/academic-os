import { loadLocalConfig } from "../config/index.js";
import { observeImports } from "../imports/observe.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runImportsCommand(
  command: "status" | "preflight",
  args: string[],
  json: boolean,
) {
  const usage = `Usage: academic-os imports ${command} --config <path> [--json]`;
  const { values } = parseArgumentTokens({
    arguments: args,
    command,
    valueFlags: ["--config"],
    booleanFlags: ["--json"],
    usage,
  });
  const path = values.get("--config");
  if (!path) throw new OperationalError("invalid-arguments", usage);
  const config = await loadLocalConfig(path);
  if (!("activeSemester" in config))
    throw new OperationalError(
      "invalid-config",
      "Imports require a cohort configuration.",
    );
  const { report } = await observeImports(config, new Date(), {
    preflight: command === "preflight",
  });
  const rows = [
    `NTULearn ${command} · ${report.outcome}`,
    ...report.sites.map((s) =>
      [s.target, s.destination, s.status].filter(Boolean).join(" · "),
    ),
  ];
  if (report.schedule && ["complete", "catch-up"].includes(report.schedule))
    rows.push(`Schedule · ${report.schedule}`);
  rows.push(...report.gaps);
  process.stdout.write(
    `${json ? JSON.stringify(report, null, 2) : rows.join("\n")}\n`,
  );
  process.exitCode =
    report.outcome === "unobserved"
      ? 2
      : report.outcome === "attention"
        ? 1
        : 0;
}
