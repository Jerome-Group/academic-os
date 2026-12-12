export const title = "First Module record activation";
const names = {
  Legacy: "Legacy authority",
  Staging: "Retaining private originals and candidates",
  Staged: "Digest-confirmed private plan",
  Applying: "Module owner held and sources rechecked",
  Retained: "Immutable records retained",
  Selected: "Selector installed, receipt absent",
  Interrupted: "Process exited, retained state preserved",
  Refused: "Refused before selection",
  ReceiptWithheld: "Selector retained, receipt withheld",
  RetryRefused: "Retry refused, receipt still absent",
  Complete: "Selected records and matching legacy verified",
};
export function state({
  phase,
  source,
  selected,
  retained,
  sourceBoundAtSelection,
}) {
  if (phase === "Complete" && source === "Changed")
    return "Receipt retained despite changed source";
  if (selected && !sourceBoundAtSelection)
    return `${names[phase]} after selecting stale input`;
  if (selected && !retained) return `${names[phase]} without retained records`;
  if (
    source === "Changed" &&
    ["Staging", "Staged", "Applying", "Retained"].includes(phase)
  )
    return "Source changed before selection";
  if (phase === "Selected" && source === "Changed")
    return "Selector installed, source changed";
  if (phase === "ReceiptWithheld" && source === "Restored")
    return "Exact source restored, receipt absent";
  return names[phase];
}
const labels = {
  Stage: "stage configured Module",
  KeepPlan: "retain digest-bound plan",
  Change: "source changes",
  Apply: "confirm plan digest and acquire Module owner",
  Retain: "reread sources and sync exclusive records",
  Select: "reread sources and create first selector",
  Refuse: "refuse changed source",
  Interrupt: "process exits",
  RefuseReadBack: "final source read refuses",
  RetryChangedSource: "retry same plan against changed source",
  Restore: "restore exact source and metadata",
  RetryExact: "retry same plan against restored source",
  ReadBack: "verify selected authority and retain receipt",
  Done: "return",
};
export function step(action, _from, to) {
  if (action === "Resume") {
    if (to.phase === "Legacy") return "restart staging to get a plan digest";
    if (to.phase === "RetryRefused")
      return "retry same plan, source still differs";
    return "retry exact retained plan";
  }
  return labels[action];
}
