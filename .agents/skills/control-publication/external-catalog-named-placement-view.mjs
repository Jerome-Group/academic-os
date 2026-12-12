const stateNames = {
  empty: "Next enrolled group eligible",
  intent: "Exact signed intent durable",
  staged: "Staged members verified",
  promoted: "Exact group exclusively promoted",
};

const stepNames = {
  Acquire: "The guarded placement owner opens",
  Release: "The guarded placement owner closes",
  Start: "Check enrolled order and source, then record the intent",
  Stage: "Verify the staged files",
  ChangeFinder: "An archived Finder file changed while the owner was closed",
  Promote: "Recheck the archive and promote the verified group",
  Settle: "Read back and settle before the next group",
};

export const title = "Ordered named placement in an enrolled catalog";
export const colors = { pending: "orange", settled: "teal", refused: "tan" };

function complete(value) {
  return Object.keys(value.settled).length === 2 && value.phase === "empty";
}

export function state(value) {
  if (value.staleFinderEffect)
    return "Promoted with a changed archived Finder file";
  if (value.phase === "staged" && !value.finderCurrent)
    return "Ready stage refuses promotion after archive drift";
  if (value.outOfOrderEffect || value.wrongDonorEffect)
    return "Effect outside the enrolled group";
  return complete(value) ? "All groups settled" : stateNames[value.phase];
}

export function group(value) {
  if (
    value.staleFinderEffect ||
    value.outOfOrderEffect ||
    value.wrongDonorEffect ||
    (value.phase === "staged" && !value.finderCurrent)
  )
    return "refused";
  return complete(value) ? "settled" : "pending";
}

export function step(action) {
  return stepNames[action.split("(")[0]] ?? null;
}
