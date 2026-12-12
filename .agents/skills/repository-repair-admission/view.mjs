export const title = "Repository repair admission";
const states = {
  Observed: "Observe the chosen checkout and upstream",
  Candidate: "Check isolated candidate",
  FailedBaseline: "Baseline failed",
  Interrupted: "Baseline interrupted, evidence retained",
  Healthy: "Healthy baseline",
  Refused: "Checkout refused",
  Blocked: "Mutable repair checkout required",
  Unavailable: "Resume observation unavailable; receipt retained",
  RepairReady: "Repair authorized",
  RepairEffects: "Repair publication or resume",
};
export const state = ({ phase }) => states[phase];
const steps = {
  Observe: "admit exact baseline or existing mutable repair",
  ResumeUnavailable: "retain the original publication receipt",
  Check: "check process exit and nested Full results",
  Authorize: "select repair capability",
  Mutate: "perform repair effects",
  Done: "complete",
};
export const step = (action) => steps[action];
