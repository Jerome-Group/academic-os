export const title = "Selected Module record update";

const states = {
  Requested: "Exact update requested",
  Owned: "Module owner held",
  Validated: "Current selector and candidate verified",
  Retained: "Intent and immutable candidate retained",
  Interrupted: "Interrupted with staged artifacts",
  Selected: "Updated selector installed",
  Verified: "Complete selected records reread",
  Refused: "Refused conflicting authority or invalid record",
};

export function state({ phase, current, candidate, valid, history }) {
  if (phase === "Refused" || (current && candidate && valid && history)) {
    return states[phase];
  }
  return states[phase] + " with unsatisfied checks";
}

export const step = (action) =>
  ({
    Own: "acquire the Module owner",
    Change: "observe a changed selector",
    Invalid: "observe invalid semantics",
    DigestChanged: "observe a changed candidate digest",
    LoseHistory: "observe missing extraction history",
    Refuse: "withhold selector replacement",
    Validate: "recheck authority and exact candidate",
    Retain: "retain intent and candidate",
    Interrupt: "process exits",
    Resume: "retry the same request",
    Select: "replace the guarded selector",
    Reread: "reread selection before keeping receipt",
    Done: "return",
  })[action];
