export const title = "Module edition placement";
const labels = {
  Check: "Read Curation Register",
  Place: "Take or verify the chosen name",
  CheckBytes: "Recheck copy and import",
  Append: "Ready to append",
  Done: "Decision recorded",
  Held: "Conflict or changed evidence",
};
export function state({ phase }) {
  return labels[phase];
}
export function step(action, from, to) {
  if (action === "Check")
    return to.phase === "Done" ? "already recorded" : "new decision";
  if (action === "Place")
    return to.phase === "Held"
      ? "different bytes"
      : "exclusive copy or existing match";
  if (action === "Readback")
    return to.phase === "Held" ? "cannot confirm" : "evidence agrees";
  if (action === "Append") return "append and sync one line";
  return from.phase === "CheckBytes" || from.phase === "Append"
    ? "interrupted, retry"
    : "retry";
}
