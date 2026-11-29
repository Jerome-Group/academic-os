export const title = "Weekly publication recovery";

const phases = {
  Prepare: "Operation prepared",
  Intent: "Exact intent retained",
  Verified: "Exact trusted provider object reread",
  Settled: "Existing intent settled by receipt",
};
const observations = {
  None: "No matching publication observed",
  Foreign: "Untrusted publication ignored",
  Exact: "Matching publication observed",
};

export function state({ phase, evidence, sends }) {
  if (sends > 1) return "Duplicate mutation sent";
  return phase === "Pending" ? observations[evidence] : phases[phase];
}

export const step = (action) =>
  ({
    KeepIntent: "retain intent before mutation",
    SendOnce: "send once",
    Observe: "enumerate current provider evidence",
    Verify: "reread exact identity and body",
    RetainReceipt: "retain the receipt",
    ResendAfterNoMatch: "send despite an unresolved intent",
    Done: "return",
  })[action];
