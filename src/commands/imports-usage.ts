export type ImportsOperation = "status" | "preflight" | "file";

export function importsUsage(command: ImportsOperation): string {
  return `Usage: academic-os imports ${command} --config <path>${command === "file" ? " [--site <key>] [--preview] [--decisions <review.json>]" : ""} [--json]`;
}
