export const title = "Module Context record proposal";
export const state = ({ phase }) =>
  ({
    inspect: "Inspect reviewed Context and current selector",
    proposed: "Return unadmitted term and decision records",
    refused: "Refuse the record proposal",
  })[phase];
export const step = (action) =>
  ({
    Report: "check current review and complete source coverage",
    Done: "return read-only result",
  })[action];
