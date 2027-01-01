export const title = "Read-only semester status";
export function state({ phase, shown, video, alert, filed }) {
  if (phase === "Local") return "Read local receipts";
  if (phase === "Check") return "Match roster and attempts";
  if (filed === "Review") return "Review conflicting attempts";
  if (alert || [shown, video].some((v) => v === "Failed" || v === "Overdue"))
    return "Show action";
  if ([shown, video].includes("Unknown")) return "Show unknown as action";
  if ([shown, video].includes("Waiting")) return "Await material";
  if (filed === "Pending") return "Await next filing";
  return "Show current";
}
export function step(action) {
  return {
    Inspect: "inspect separately",
    Report: "display status, semester plans and grouped activity",
    Refresh: "refresh",
  }[action];
}
