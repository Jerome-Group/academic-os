export const title = "Bootstrap an external catalog under the pinned owner";

const phases = {
  empty: "Pinned empty ledger",
  reserved: "Namespace reservation durable",
  torn: "Partial claim retained",
  claimed: "Canonical two-row ledger",
};

export const state = (v) =>
  v.pinned ? phases[v.prefix] : "Catalog replaced, further appends blocked";

export function step(action, from) {
  if (action === "ReplaceCatalog") return "Another catalog takes its place";
  if (action === "Reserve") return "Bootstrap owner appends reservation";
  if (action === "InterruptDuringClaim") return "Process stops during claim";
  if (action === "Claim")
    return from.prefix === "torn"
      ? "New owner completes missing bytes"
      : "Owner appends claim";
  return null;
}
