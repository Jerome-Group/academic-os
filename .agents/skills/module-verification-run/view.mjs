export const title = "Owned synthetic verification run";
export function state({ state, input, owner, child }) {
  if (state === "Observed")
    return input !== "accepted" || owner !== "private"
      ? "Observed input or owner refused"
      : "Exact kit and private root confirmed";
  if (state === "Running")
    return child ? "Bounded child running" : "Read-only checks running";
  if (state === "Drained")
    return child ? "Child remains live" : "Workers exited";
  return {
    Requested: "Run requested",
    Reserved: "Private claim written",
    Refused: "Request refused before allocation",
    ReadBack: "Retained proof read back",
    InterruptionRecorded: "Interruption receipt read back",
    InterruptionUnconfirmed: "Interruption receipt unconfirmed",
  }[state];
}
export const step = (action) =>
  ({
    Observe: "check exact inputs and owner",
    Reserve: "reserve an admitted run",
    Drive: "drive the declared checks",
    Drain: "await worker settlement",
    ReadProof: "read back retained evidence",
    Interrupt: "report interrupted run",
    Done: "return outcome",
  })[action];
