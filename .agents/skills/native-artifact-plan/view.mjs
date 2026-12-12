export const title = "Native artifact plan compilation";

const descriptions = {
  source: "Check source observation",
  destination: "Check distinct destination and occupancy",
  tree: "Validate raw membership and parents",
  retention: "Check reserved controls and retained paths",
  classification: "Check classification coverage",
  naming: "Resolve names and confirm complete output",
  compiled: "Emit an unadmitted plan",
  refused: "Refuse the packet",
};

export const state = ({ phase }) => descriptions[phase];

export const step = (_action, _from, to) =>
  to.phase === "refused" ? "check fails" : "check passes";
