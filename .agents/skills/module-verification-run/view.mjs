export const title = "Owned verification run";
export function state({ state, input, source, owner, child }) {
  if (state === "Observed") {
    if (owner === "wrong-scope") return "Fixed owner scope differs";
    if (input !== "accepted" || owner !== "private")
      return "Observed input or owner refused";
    return source === "acquired"
      ? "Held kit and acquired root confirmed"
      : "Synthetic kit and private root confirmed";
  }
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
