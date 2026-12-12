export const title = "Discovery verification";

export function state({ phase, checks, outcome, remaining }) {
  const observed = Object.values(checks);
  const failed = observed.some((result) => result !== "passed");
  if (phase === "Reported")
    return outcome === "passed" ? "Discovery passed" : "Discovery failed";
  if (observed.length === 0 && remaining === 0)
    return phase === "Ready"
      ? "Budget exhausted before core check"
      : "Core started after budget expiry";
  if (observed.length === 0)
    return phase === "Ready"
      ? "Ready for core fixtures"
      : "Running core fixtures";
  if (observed.length === 1) {
    if (remaining === 0)
      return phase === "Ready"
        ? "Budget exhausted after core check"
        : "Publication started after budget expiry";
    if (phase === "Ready")
      return failed ? "Core check failed" : "Core check passed";
    return failed
      ? "Running publication after core failure"
      : "Running publication after core pass";
  }
  return failed ? "A stage failed" : "Both stages passed";
}

export function step(action) {
  if (action === "StartStage") return "start the next child";
  if (action === "ObserveClose") return "retain the child's outcome";
  if (action === "RecordBudgetTimeout")
    return "record timeout without starting";
  if (action === "Report") return "report both stage outcomes";
  return "done";
}
