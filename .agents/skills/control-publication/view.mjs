export const title = "Control publication selection and settlement";

const names = {
  Start: "Awaiting publication",
  Owned: "Publication owner held",
  CandidateVerified: "Immutable generation verified",
  Refused: "Changed expected head refused",
  Selected: "Candidate selected",
  Observed: "Selected bytes observed",
  ReceiptRetained: "Receipt retained",
  Settled: "Publication settled",
};

const labels = {
  Observe: "claim the owner and observe the head",
  VerifyCandidate: "retain and verify the generation",
  Refuse: "head differs from expected",
  Select: "replace the selected head",
  ReadBack: "reread the selected header",
  Retain: "retain the publication receipt",
  Settle: "settle the publication",
  Done: "command exits",
};

export function state({ phase }) {
  return names[phase];
}

export function step(action) {
  return labels[action];
}
