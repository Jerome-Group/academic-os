export const title = "Retained verification run";
export const state = ({ phase }) =>
  ({
    inspect: "Inspect retained run",
    verified: "Owned exact evidence verified",
    refused: "Retained evidence refused",
  })[phase];
export const step = (action) =>
  ({
    Report: "check owner, evidence and settlement",
    Done: "return outcome",
  })[action];
