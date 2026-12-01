export const title = "Canonical cheatsheet preparation readback";

const states = {
  Start: "Read the selected Module generation",
  Validated: "Canonical controls validated",
  Scanned: "Mapped sources scanned",
  Returned: "Report preparation evidence",
  Refused: "Refuse preparation",
};

const actions = {
  ValidateGeneration: "check the selected paths and bytes",
  ScanSources: "hash mapped sources and inventory the Module",
  ReadBack: "confirm all authority inputs",
  Done: "preparation settles",
};

export const state = ({ phase }) => states[phase];
export const step = (action) => actions[action];
