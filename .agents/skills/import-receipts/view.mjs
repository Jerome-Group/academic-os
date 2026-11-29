export const title = "NTULearn import receipt freshness";

const labels = {
  missing: "Receipt missing",
  invalid: "Receipt invalid",
  running: "Importer still running",
  partial: "Importer completed partially",
  failed: "Importer failed",
  current: "Current completed receipt",
  stale: "Completed receipt too old",
};

export function state({ phase, source, lifecycle, age, status }) {
  if (phase === "Awaiting") return "Awaiting configured import root";
  if (phase === "Reported") return `${labels[status]} reported`;
  if (source !== "valid") return labels[source];
  if (lifecycle !== "complete") return labels[lifecycle];
  return age === "recent"
    ? "Recent completed evidence"
    : "Older completed evidence";
}

export const step = (action) =>
  ({
    Observe: "read configured producer evidence",
    Report: "validate status and freshness",
    Done: "return the observation",
  })[action];
