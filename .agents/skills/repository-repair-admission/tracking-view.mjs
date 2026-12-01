export const title = "Dedicated checkout synchronization";

export function state({ phase, mode, kind, advanced, observed }) {
  if (phase === "Awaiting") return "Awaiting checkout";
  if (phase === "Decided")
    return advanced ? "Upstream main checked out" : "Checkout kept";
  if (observed !== "behind") return "Checkout cannot advance";
  return mode === "fresh" && kind === "dedicated"
    ? "Dedicated main behind upstream"
    : "Observation only";
}

export const step = (action) =>
  ({
    Observe: "observe mode and checkout",
    Advance: "fast-forward and reread",
    Keep: "preserve checkout",
    Done: null,
  })[action];
