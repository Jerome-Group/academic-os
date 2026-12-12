export const title = "Generated Module Activity closeout";

const states = {
  Prepared: "Prepared activity evidence",
  ReleaseAccepted: "Release admitted, before plan rederivation",
  RefusedRelease: "Release refused with ledger unchanged",
  RefusedPlan: "Changed plan refused with ledger unchanged",
  Admitted: "Plan rederived and admitted",
  Selected: "Generation selected before receipt",
  ReconcilingStaleClose: "Stale close starts by reconciling pending selection",
  SettledBeforeStaleRefusal:
    "Original receipt retained before checking stale head",
  StaleRefused: "Stale close refused, original receipt already retained",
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
    CheckRelease: "check the active release",
    Rederive: "rederive the full frozen plan",
    Select: "select a complete generation",
    Settle: "retain the selected receipt",
    BeginStaleClose: "receive stale close",
    SettleBeforeStaleRefusal: "settle the selected original request",
    RefuseStaleClose: "refuse the stale head",
    RetryOriginal: "return the original receipt on retry",
    LaterSelection: "select a later generation",
    Replay: "replay the original request",
    Done: "return the outcome",
  })[action];
