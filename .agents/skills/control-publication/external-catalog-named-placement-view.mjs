const stateNames = {
  empty: "Next enrolled group eligible",
  intent: "Exact signed intent durable",
  staged: "Staged members verified",
  promoted: "Exact group exclusively promoted",
};

const stepNames = {
  Start: "Check enrolled order and source, then record the intent",
  Advance: "Verify stage or promote the verified group",
  Settle: "Read back and settle before the next group",
};

export const title = "Ordered named placement in an enrolled catalog";
export const colors = { pending: "orange", settled: "teal", refused: "tan" };

export function state(value) {
  if (value.outOfOrderEffect || value.wrongDonorEffect)
    return "Effect outside the enrolled group";
  return value.settled.length === 2 && value.phase === "empty"
    ? "All groups settled"
    : stateNames[value.phase];
}

export function group(value) {
  if (value.outOfOrderEffect || value.wrongDonorEffect) return "refused";
  return value.settled.length === 2 && value.phase === "empty"
    ? "settled"
    : "pending";
}

export function step(action) {
  return stepNames[action] ?? null;
}
