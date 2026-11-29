export const title = "Morning Module session scheduling";

export function state({ phase, active, completed }) {
  if (phase === "Prelude") return "Shared prelude";
  if (phase === "Reported")
    return completed.length === 3
      ? "Report published"
      : "Report published early";
  if (completed.length === 3) return "Every Module finished";
  if (active.length === 0) return "Ready for Module work";
  return `${active.length} Module sessions active`;
}

const steps = {
  Begin: "finish the prelude",
  Start: "start the next configured Module",
  Finish: "record a Module outcome",
  Report: "publish the cohort report",
  Done: "return the report",
};

export const step = (action) => steps[action];
