export const title = "Exact Task journal identity";
export const state = (v) =>
  v.phase === "empty"
    ? "No journal"
    : `${v.phase}: ${v.task === 0 ? "identity unknown" : "identity retained"}`;
export const step = (action) =>
  ({
    Prepare: "Persist plan before sending",
    Write: "Persist allowed result or retry",
    Replay: "Read journal again",
  })[action] ?? action;
