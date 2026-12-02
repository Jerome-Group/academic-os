export const title = "Native receipt staging and settlement";

const names = {
  reserved: "A receipt slot is reserved",
  created: "A receipt staging file exists",
  retained: "An unclaimed file is retained",
  claimed: "The staging file is owned",
  moved: "The receipt reached its final name",
  unobserved: "Final receipt awaits observation",
  observed: "Final receipt identity verified",
  refused: "Foreign receipt refused",
  settled: "Receipt settled",
  admitted: "Copy admitted",
};

export function state(value) {
  if (value.phase === "unobserved" && value.final !== value.claim)
    return "Matching foreign receipt at the final name";
  if (value.phase === "observed" && value.observed !== value.claim)
    return "Matching foreign receipt accepted";
  if (value.phase === "admitted" && !value.settled)
    return "Copy admitted before receipt settlement";
  return names[value.phase];
}

const labels = {
  Create: "create a new staging file",
  LoseUnclaimed: "stop before recording ownership",
  ChooseNext: "choose the next reserved slot",
  Claim: "record exclusive ownership",
  Move: "rename the owned receipt exclusively",
  LoseObservation: "stop after the rename",
  ReplaceWithMatchingBytes: "replace the receipt with matching bytes",
  Readback: "check the exact final identity",
  Settle: "record receipt settlement",
  Admit: "return the admitted source",
};

export function step(action) {
  return labels[action];
}
