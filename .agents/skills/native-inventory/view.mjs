export const title = "Native inventory observation";

const states = {
  AwaitingAdapter: "Awaiting filesystem observation",
  AdapterBound: "Installed scanner verified",
  Unavailable: "Scanner unavailable or unverified",
  FirstObserved: "First walk recorded",
  CompareWalks: "Compare both walks",
  Observed: "Complete observation with fingerprint",
  Refused: "Source or observation refused",
  Incomplete: "Incomplete observation without a fingerprint",
};

const steps = {
  CheckAdapter: "check the installed scanner",
  RejectRoot: "refuse a root alias",
  InvalidOutput: "reject malformed helper output",
  FirstWalk: "observe the physical root",
  SecondWalk: "observe the same root again",
  Report: "decide from the two observations",
  Done: "return the report",
};

export const state = ({ phase }) => states[phase];
export const step = (action) => steps[action];
