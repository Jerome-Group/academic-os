export const title = "Historical NTULearn curation keys";

export function state({ phase, match, digest }) {
  if (phase === "Awaiting") return "Observe importer sources";
  if (phase === "Matched") {
    if (match === "current") return "Current decision found";
    if (match === "exclusive-root")
      return "One historical key in the declared root";
    return "No safe historical match";
  }
  if (phase === "Checked")
    return digest === "same"
      ? "Exact source digest confirmed"
      : "Source digest unverified";
  if (phase === "Reused") return "Evaluate historical decision and output";
  if (phase === "Current") return "Evaluate current decision and output";
  return "Keep source in the worklist";
}

export const step = (action) =>
  ({
    Match: "look up the current decision and root key",
    Read: "compare the observed source digest",
    UseCurrent: "keep the current decision",
    RequireReview: "leave review pending",
    Decide: "apply the digest check",
    Done: "return the observation",
  })[action];
