export const title = "NTULearn scheduled site coverage";

const labels = {
  missing: "Receipt missing",
  legacy: "Unverified legacy receipt",
  refused: "Site refused",
  invalid: "Invalid or changing evidence",
  running: "Importer still running",
  partial: "Importer completed partially",
  failed: "Importer failed",
  current: "Current completed receipt",
  missed: "Missed scheduled coverage",
};

export function state({ phase, source, lifecycle, window, status }) {
  if (phase === "Awaiting") return "Awaiting configured import root";
  if (phase === "Reported") return `${labels[status]} reported`;
  if (source !== "valid") return labels[source];
  if (lifecycle !== "complete") return labels[lifecycle];
  return window === "scheduled"
    ? "Verified scheduled completion"
    : "Completion outside current run";
}

export const step = (action) =>
  ({
    Observe: "read configured producer evidence",
    Report: "check attempt and coverage",
    Done: "return the observation",
  })[action];
