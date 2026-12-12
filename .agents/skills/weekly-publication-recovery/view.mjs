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

export function state({ phase, evidence, readback, sends }) {
  if (sends > 1) return "Duplicate mutation sent";
  if (phase === "Verified" && readback !== "Exact")
    return "Enumeration accepted without direct readback";
  if (phase === "Pending" && readback === "Unavailable")
    return "Direct read unavailable, intent stays pending";
  if (phase === "Pending" && readback === "Changed")
    return "Direct read changed, intent stays pending";
  return phase === "Pending" ? observations[evidence] : phases[phase];
}

export const step = (action) =>
  ({
    KeepIntent: "retain intent before mutation",
    SendOnce: "send once",
    Observe: "enumerate current provider evidence",
    Verify: "request the direct readback",
    UseEnumerationAsReadback: "skip the direct reread",
    RetainReceipt: "retain the receipt",
    ResendAfterNoMatch: "send despite an unresolved intent",
    Done: "return",
  })[action];
