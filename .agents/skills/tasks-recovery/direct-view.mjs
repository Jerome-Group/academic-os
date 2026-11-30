export const title = "Direct Task recovery before a provider write";

const states = {
  pending: "Direct Task request received",
  observed: "Provider and register observed",
  captured: "Prior observation saved",
  parked: "Parked before provider write",
  sent: "Provider write attempted",
  settled: "Provider outcome reported",
};

const steps = {
  Observe: "Read live Tasks and register",
  Capture: "Retain prior provider and register state",
  Park: "Refuse the write",
  Send: "Send to Google Tasks",
  Settle: "Report verified or uncertain result",
  Done: "Return the result",
};

export const state = ({ phase }) => states[phase];
export const step = (action) => steps[action];
