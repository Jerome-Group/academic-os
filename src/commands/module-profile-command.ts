import { loadLocalConfig } from "../config/index.js";
import { localProfiles } from "../curation/profile.js";
import { reason } from "../imports/targets.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export async function runModuleProfileCommand(args: string[], json: boolean) {
  const usage =
    "Usage: academic-os module profile --config <path> [--module <code>] (--preview | --apply) [--json]";
  const { values, flags } = parseArgumentTokens({
    arguments: args,
    command: "profile",
    valueFlags: ["--config", "--module"],
    booleanFlags: ["--json", "--preview", "--apply"],
    usage,
  });
  const path = values.get("--config");
  if (!path || flags.has("--preview") === flags.has("--apply"))
    throw new OperationalError("invalid-arguments", usage);
  const config = await loadLocalConfig(path);
  if (!("activeSemester" in config))
    throw new OperationalError(
      "invalid-config",
      "Profiles require a cohort configuration.",
    );
  const result = await localProfiles(
    config,
    values.get("--module"),
    flags.has("--preview"),
  ).catch((error) => {
    throw new OperationalError("invalid-target", reason(error));
  });
  process.stdout.write(
    `${
      json
        ? JSON.stringify(result, null, 2)
        : [
            ...result.profiles.map(
              (p) =>
                p.target +
                " · " +
                p.sources.length +
                " sources · " +
                (p.changes.join(", ") || "unchanged"),
            ),
            ...result.gaps,
          ].join("\n")
    }\n`,
  );
  if (result.gaps.length) process.exitCode = 2;
}
