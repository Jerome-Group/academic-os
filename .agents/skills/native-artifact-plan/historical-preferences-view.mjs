export const title = "Historical shared Preferences projection";

const descriptions = {
  packet: "Check private packet and release",
  archive: "Verify detached archive",
  pin: "Match the archived and governing pins",
  overlay: "Check for local Preferences",
  closingRead: "Recheck the packet and governing pin",
  projected: "Return unadmitted Preferences controls",
  refused: "Refuse the projection",
};

export const state = ({ phase }) => descriptions[phase];
export const step = (_action, _from, to) =>
  to.phase === "refused" ? "check fails" : "check passes";
