export const title = "Academic OS pull-request verification";

export function state({ phase }) {
  return {
    new: "Candidate selected",
    running: "Repository checks running",
    observed: "Results checked",
    registered: "Success reported",
    refused: "Verification refused",
  }[phase];
}

export function step(action) {
  return {
    Start: "verify candidate and start",
    Shift: "head or protected base moves",
    Observe: "finish scan and repository checks",
    Publish: "check freshness and report result",
    Retry: "select a fresh candidate",
  }[action];
}
