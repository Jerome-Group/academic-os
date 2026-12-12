export const title = "Module edition placement";
const labels = {
  Check: "Read Curation Register",
  Place: "Take or verify the chosen name",
  Stage: "Stage extended register",
  Recheck: "Recheck copy and import",
  Exchange: "Exchange register files",
  Compare: "Verify captured edit",
  Done: "Decision recorded",
  Held: "Conflict or changed evidence",
};
export function state({ phase }) {
  return labels[phase];
}
export function step(action, _from, to) {
  if (action === "Restart") return "retry";
  if (action === "Check")
    return {
      Done: "already recorded",
      Compare: "finish interrupted exchange",
      Held: "unresolved edit",
      Place: "new or prepared",
    }[to.phase];
  if (action === "Place")
    return to.phase === "Held"
      ? "different bytes"
      : "exclusive copy or existing match";
  if (action === "Stage")
    return to.phase === "Held" ? "incomplete write" : "verify prepared file";
  if (action === "Readback")
    return to.phase === "Held" ? "cannot confirm" : "evidence agrees";
  if (action === "Exchange") return "atomic exchange";
  if (action === "Compare")
    return to.phase === "Held" ? "retain conflict" : "clear verified capture";
  throw new Error("Unknown transition");
}
