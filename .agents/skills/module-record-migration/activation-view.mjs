export const title = "First Module record activation";
const names = {
  Legacy: "Legacy authority",
  Staging: "Retaining exact private source and candidates",
  Staged: "Digest-confirmed private plan",
  Applying: "Module owner held and sources rechecked",
  Retained: "Immutable records exclusively retained",
  Selected: "First selector exclusively retained",
  Interrupted: "Interrupted with exact retained state",
  Refused: "Source or authority changed: refused",
  Complete: "Selected records and untouched legacy verified",
};
export function state({ phase, current }) {
  return current ||
    ["Legacy", "Interrupted", "Refused", "Complete"].includes(phase)
    ? names[phase]
    : `${names[phase]}: source or competing authority changed`;
}
const labels = {
  Stage: "stage exact configured Module",
  KeepPlan: "confirm coherent sources and private plan",
  Change: "source or competing authority changes",
  Apply: "confirm plan digest and acquire Module owner",
  Retain: "reread sources and sync exclusive records",
  Select: "reread sources and create first selector",
  Refuse: "refuse changed preconditions",
  Interrupt: "process exits",
  Resume: "retry exact plan",
  ReadBack: "verify selector and retain before/after receipt",
  Done: "return",
};
export function step(action) {
  return labels[action];
}
