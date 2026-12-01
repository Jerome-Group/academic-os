export const title = "Ordinary mathematical checker custody";
export const state = ({ phase }) =>
  ({
    inspect: "Inspect ordinary checker evidence",
    satisfied: "Ordinary formal requirement satisfied",
    unmet: "Ordinary formal requirement unmet",
  })[phase];
export const step = (action) =>
  ({
    Report: "verify exact request, checker, correspondence and assumptions",
    Done: "return read-only result",
  })[action];
