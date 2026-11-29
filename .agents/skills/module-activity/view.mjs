export const title = "Generated Module Activity closeout";

const states = {
  Prepared: "Prepared activity evidence",
  Admitted: "Plan rederived and admitted",
  Refused: "Refused with ledger unchanged",
  Selected: "Generation selected before receipt",
  Reported: "Original receipt retained",
  LaterSelected: "A later generation is current",
  Replayed: "Original receipt returned",
};

const inputs = {
  exact: "Exact frozen plan",
  changed: "Changed frozen plan",
  "old-release": "Plan belongs to a different release",
};

export const state = ({ phase, plan }) =>
  phase === "Observed" ? inputs[plan] : states[phase];

export const step = (action) =>
  ({
    ReadPlan: "read the submitted plan",
    Check: "check release and rederive closeout",
    Select: "select a complete generation",
    Settle: "retain the selected receipt",
    LaterSelection: "select a later generation",
    Replay: "replay the original request",
    Done: "return the outcome",
  })[action];
