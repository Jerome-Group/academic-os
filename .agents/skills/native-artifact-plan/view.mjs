export const title = "Native artifact plan compilation";

const descriptions = {
  source: "Check source observation",
  destination: "Check distinct destination and occupancy",
  retention: "Check reserved controls and retained paths",
  classification: "Check classification coverage",
  naming: "Resolve the complete naming set",
  compiled: "Emit an unadmitted plan",
  refused: "Refuse the packet",
};

export const state = ({ phase }) => descriptions[phase];

export const step = (_action, _from, to) =>
  to.phase === "refused" ? "check fails" : "check passes";
