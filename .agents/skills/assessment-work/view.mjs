export const title = "Coursework handoff";
export function state({ phase, drift, saved, parent }) {
  if (phase === "Plan" && (drift || saved !== parent))
    return "File or parent changed";
  return {
    Inspect: "Inspect the case",
    Plan: "Review exact work and files",
    Writing: "Write hidden copy",
    Staged: "Whole copy verified",
    Held: "Resolve a conflict",
    Readback: "Verify the new revision",
    Saved: "Reopen saved work",
  }[phase];
}
export function step(action, from, to) {
  if (state(from) === state(to)) return null;
  return {
    Review: "plan",
    Edit: "file edited",
    CompetingSave: "another revision arrived",
    Prepare: "stage",
    Sync: "sync and reread",
    Interrupt: "retry after interruption",
    Append: "commit once",
    Hold: "refuse stale input",
    Reopen: from.phase === "Held" ? "reinspect" : "read back",
    Retry: "reuse checkpoint",
  }[action];
}
