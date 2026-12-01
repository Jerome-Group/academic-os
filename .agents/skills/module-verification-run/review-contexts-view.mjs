export const title = "Retained individual review context";
export const state = ({ phase }) =>
  ({
    inspect: "Inspect retained review request",
    verified: "Fixed review context verified",
    unmet: "Review context unavailable or refused",
  })[phase];
export const step = (action) =>
  ({
    Report: "verify custody, bindings and original run",
    Done: "return read-only result",
  })[action];
