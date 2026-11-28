export const title = "Scoped pinned document refresh";

export function state({ phase, changed }) {
  if (phase === "Start") return "Awaiting refresh";
  if (phase === "Previewed")
    return changed
      ? "Previewed source changed"
      : "Exact historical document selected";
  if (phase === "BackedUp")
    return changed ? "Backed-up source changed" : "Original bytes backed up";
  if (phase === "Refused") return "Refresh refused";
  return "Selected copy updated and read back";
}

const labels = {
  Preview: "preview one historical cohort and path",
  SourceChanges: "source bytes change",
  VerifyAndBackup: "verify and retain the original",
  Write: "replace and reread the selected copy",
  Refuse: "refuse a stale source",
  Done: "finish",
};

export function step(action) {
  return labels[action];
}
