export const title = "Typed Module Context review";

const phases = {
  start: "Awaiting private candidate",
  candidate: "Check typed evidence and graph",
  observe: "Observe current Module preview",
  "check-spans": "Match every source span",
  refused: "Review refused",
  "needs-review": "Unresolved spans retained",
  validated: "Candidate validated",
};
const actions = {
  ReadCandidate: "read exact candidate bytes",
  CheckGraph: "check candidate schema and graph",
  ComparePreview: "compare offering, authority and source",
  CheckSpans: "check all span dispositions",
  Done: "end review",
};

export function state({ phase }) {
  return phases[phase];
}

export function step(action) {
  return actions[action];
}
