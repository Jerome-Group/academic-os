import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import { readMountedRecordReport } from "../mounted/module-records.js";
import { resolveRecordModule } from "../mounted/resolve-record-module.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runModuleInspectCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const usage =
    "Usage: academic-os module inspect (--root <module-root> [--personal] | --config <path> [--semester <semester> --module <module>]) [--json]";
  const { flags, values } = parseArgumentTokens({
    arguments: arguments_,
    command: "inspect",
    valueFlags: ["--root", "--config", "--semester", "--module"],
    booleanFlags: ["--json", "--personal"],
    usage,
  });
  const personal = flags.has("--personal");
  const root = values.get("--root");
  const configPath = values.get("--config");
  const semester = values.get("--semester");
  const module = values.get("--module");
  if (
    (root === undefined) === (configPath === undefined) ||
    (semester === undefined) !== (module === undefined) ||
    (root !== undefined && semester !== undefined) ||
    (personal && !root?.trim())
  )
    throw new OperationalError("invalid-arguments", usage);
  const target =
    root === undefined
      ? await inspectConfigured(configPath ?? "", semester, module)
      : await resolveRecordModule(root, personal);
  const report = await readMountedRecordReport(target.root, target);
  process.stdout.write(
    (json
      ? JSON.stringify(report, null, 2)
      : report.records
          .map((record) => record.path + " " + record.sha256)
          .join("\n")) + "\n",
  );
}

async function inspectConfigured(
  path: string,
  semester: string | undefined,
  module: string | undefined,
) {
  const [{ loadLocalConfig }, { requireLocalConfig }] = await Promise.all([
    import("../config/load-local-config.js"),
    import("../config/parse-config.js"),
  ]);
  const config = await loadLocalConfig(path);
  const target =
    "activeSemester" in config
      ? resolveConfiguredAuditTarget(config, semester ?? "", module ?? "")
      : requireLocalConfig(config);
  if (
    !("activeSemester" in config) &&
    semester !== undefined &&
    (target.semester !== semester || target.module !== module)
  )
    throw new OperationalError(
      "invalid-arguments",
      "Explicit target conflicts with the local configuration.",
    );
  const mounted = await resolveTarget(target);
  return {
    root: mounted.moduleRoot,
    module: mounted.module,
    semester: mounted.semester,
  };
}
