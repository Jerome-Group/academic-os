export const title = "Selected Task Register refresh";

const names = {
  Confirmed: "Provider change confirmed",
  Observing: "Reading Task Register and selector",
  Stale: "Register refresh reports stale",
  WritingTemporary: "Writing unselected temporary records",
  IntentAndCandidate: "Intent and immutable Task Register retained",
  Interrupted: "Interrupted before selection",
  Selected: "New Task Register selected",
  Fresh: "Selected Task Register verified",
};

const labels = {
  Read: "refresh the local register",
  Compete: "another change selects a different record",
  Refuse: "refuse the stale selector",
  Prepare: "start retaining the intent and candidate",
  Stage: "keep a verified candidate",
  Interrupt: "process exits",
  Resume: "read the current selector and retry the refresh",
  Select: "replace the selector",
  ReadBack: "verify the selected register",
  Done: "return a fresh receipt",
};

export function state({ phase, capturedCurrent }) {
  return phase === "Observing" && !capturedCurrent
    ? "Selector changed during refresh"
    : names[phase];
}

export function step(action) {
  return labels[action];
}
