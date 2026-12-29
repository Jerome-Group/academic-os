import { loadLocalConfig } from "../config/index.js";
import { OperationalError } from "../operational-error.js";
import { runMorningRoutine } from "../routine/run-morning-routine.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runRoutineMorningCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const usage =
    "Usage: academic-os routine morning --config <path> [--rebuild] [--json]";
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "morning",
    valueFlags: ["--config"],
    booleanFlags: ["--rebuild", "--json"],
    usage,
  });
  const path = values.get("--config");
  if (!path) throw new OperationalError("invalid-arguments", usage);
  const config = await loadLocalConfig(path);
  if (!("activeSemester" in config))
    throw new OperationalError(
      "invalid-config",
      "Morning requires a cohort configuration.",
    );
  const report = await runMorningRoutine(
    config,
    new Date(),
    flags.has("--rebuild"),
  );
  const lines = [
    `${report.date} · checked ${report.covered} local Task registers`,
    ...report.changed.map((target) => `Updated records · ${target}`),
    ...report.due.map(
      (item) => `Due ${item.date} · ${item.target} · ${item.title}`,
    ),
    ...report.decisions.map((item) => `Decision · ${item}`),
    ...report.gaps.map((item) => `Could not check · ${item}`),
  ];
  process.stdout.write(
    `${json ? JSON.stringify(report, null, 2) : lines.join("\n")}\n`,
  );
  if (report.gaps.length) {
    process.exitCode = 2;
    process.send?.(
      report.waitingForAccess ? "morning-waiting" : "morning-attention",
    );
  }
}
