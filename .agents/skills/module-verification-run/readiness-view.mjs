export const title = "Retained candidate readiness";
export const state = ({ phase }) =>
  ({
    inspect: "Inspect retained candidate evidence",
    ready: "Isolated candidate ready",
    unmet: "Candidate prerequisites unmet",
  })[phase];
export const step = (action) =>
  ({
    Report: "check exact run, coverage, evaluation and reviews",
    Done: "return read-only result",
  })[action];
