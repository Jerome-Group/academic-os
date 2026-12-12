export const title = "Read-only Context transition check";

const names = {
  proposal: "Check the current Context proposal",
  graph: "Check the selected destination graph",
  records: "Compare the proposed terms and accepted decisions",
  archives: "Read the original records and Context intervals",
  readback: "Confirm the source and destination readbacks",
  checked: "Report the checked plan as unadmitted",
  refused: "Refuse the proposed transition",
};

export const state = ({ phase }) => names[phase];

export const step = (_action, _from, to) =>
  to.phase === "refused" ? "check fails" : "check passes";
