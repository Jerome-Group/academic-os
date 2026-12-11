export const title = "Academic OS pull-request verification";

export function state({ phase }) {
  return {
    new: "Candidate selected",
    running: "Repository checks running",
    observed: "Results checked",
    admitted: "Reviewed squash admitted",
    refused: "Verification refused",
  }[phase];
}

export function step(action, _from, to) {
  if (action === "Start")
    return to.phase === "running"
      ? "verify candidate and start"
      : "refuse stale inputs before checks";
  if (action === "Admit")
    return to.phase === "admitted"
      ? "admit current template and passing proofs"
      : "refuse stale, failed or incomplete evidence";
  return {
    Shift: "head or protected base moves",
    Observe: "finish template, scan, model and runtime checks",
    Retry: "select a fresh candidate",
  }[action];
}
