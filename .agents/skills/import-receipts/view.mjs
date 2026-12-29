export const title = "NTULearn receipt admission";

const labels = {
  skipped: "Morning filing skipped",
  unobserved: "Schedule unavailable",
  invalid: "Invalid or changed evidence",
  missing: "Receipt missing",
  legacy: "Legacy receipt unverified",
  running: "Importer still running",
  failed: "Importer failed",
  refused: "Site refused",
  pending: "Scheduled coverage pending",
  missed: "Scheduled coverage missed",
  held: "Scheduled coverage held",
  verified: "Manual completion admitted",
  current: "Scheduled completion admitted",
};

export function state({ status, released, weekly }) {
  if (weekly === "fresh") return "Verified weekly lesson filed";
  if (weekly === "replayed") return "Unchanged lesson retained";
  if (weekly !== "waiting") return "Weekly evidence held";
  if (status === "unreported") return "Check configured import";
  if (status === "partial")
    return released
      ? "Manual verified subset admitted"
      : "Partial evidence held";
  return labels[status];
}

export function step(action, { mode, schedule }, to) {
  if (action === "CheckWeekly") return `check weekly attempt · ${to.weekly}`;
  if (action === "Repeat") return "process next ordinary receipt";
  if (action === "Done") return "return the report";
  if (mode === "disconnected") return "leave morning filing disconnected";
  if (schedule === "future") return "reject future timestamps";
  return "check receipt and configured schedule";
}
