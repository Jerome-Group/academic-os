export const title = "Private diagnostics from one Full verification run";

export function state({
  phase,
  outcome,
  receipt,
  attempts,
  complete,
  exposesRaw,
}) {
  if (phase === "ready") return "Ready to verify";
  if (phase === "observed") {
    if (attempts === 2) return "Full ran twice";
    if (outcome === "passed") return "Full passed";
    return receipt === "matched"
      ? "Failed with matching output"
      : "Failed with incomplete evidence";
  }
  if (exposesRaw) return "Raw output exposed";
  if (outcome === "passed") return "Healthy result";
  return complete ? "Failure diagnosed privately" : "Diagnostics incomplete";
}

export function step(action) {
  const steps = {
    Run: "run Full once",
    Repeat: "rerun for failure output",
    Settle: "return the bounded result",
  };
  return steps[action] ?? null;
}
