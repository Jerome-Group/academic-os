export const title = "Historical controller projection";

const descriptions = {
  packet: "Check exact private packet",
  release: "Check current runtime release",
  custody: "Recompile the archived plan and verify the receipt",
  controls: "Match and project archived controllers",
  closingRead: "Read the packet again",
  projected: "Return an unadmitted projection",
  refused: "Refuse the packet",
};

export const state = ({ phase }) => descriptions[phase];

export const step = (_action, _from, to) =>
  to.phase === "refused" ? "check fails" : "check passes";
