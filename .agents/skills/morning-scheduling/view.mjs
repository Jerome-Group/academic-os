export const title = "Daily records and due work";
const names = {
  Start: "Check record fingerprints",
  Read: "Validate current files",
  Reuse: "Reuse recent records",
  Observed: "Valid records",
  Gap: "Missing or invalid records",
  Checked: "Check open work against today's date",
  Reported: "Report due work",
  Waiting: "Report due work and wait for access",
  Incomplete: "Report a gap",
};
export function state({ phase }) {
  return names[phase];
}
export function step(action, from, to) {
  if (action === "Check")
    return to.cached ? "unchanged" : "new, changed or expired";
  if (action === "Read")
    return to.phase === "Gap" ? "cannot verify" : "read succeeds";
  if (action === "Review") return "evaluate the current date";
  if (action === "Publish") return "write the private report";
  return from.phase === "Checked"
    ? "retry after interruption"
    : "start another morning";
}
