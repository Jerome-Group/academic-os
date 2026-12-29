export type ImportsOperation = "status" | "preflight" | "file" | "register";

export function importsUsage(command: ImportsOperation): string {
  return `Usage: academic-os imports ${command} --config <path>${command === "file" ? " [--site <key>] [--preview] [--decisions <review.json>]" : command === "register" ? " [--preview]" : ""} [--json]`;
}

export const finishUsage = [
  "Usage: academic-os finish --config <private-config> --request <json-file> [--json] [--start]",
  "       academic-os finish --schema --action <inspect|plan|commit|resume|clock>",
  "       academic-os finish --schema [--inline]",
  "       academic-os finish --help",
];

export const tasksApplyPlanUsage =
  "Usage: academic-os tasks apply-plan --config <path> --plan <path> [--timing <path>] [--reconcile-create <path>] [--json]";

export const tasksProvisionUsage =
  "Usage: academic-os tasks provision --config <path> (--semester <semester> --module <module> | --research-project <key>) [--apply [--recover-list-id <id> --owner-evidence <reference>]] [--json]";
