export const title = "Read-only semester status";
export function state({ phase, shown, video, alert }) {
  if (phase === "Local") return "Read local receipts";
  if (phase === "Check") return "Match roster and attempts";
  if (alert || [shown, video].some((v) => v === "Failed" || v === "Overdue"))
    return "Show action";
  if ([shown, video].includes("Unknown")) return "Show unknown as action";
  if ([shown, video].includes("Waiting")) return "Await material";
  return "Show current";
}
export function step(action) {
  return {
    Inspect: "inspect separately",
    Report: "redact and display",
    Refresh: "refresh",
  }[action];
}
