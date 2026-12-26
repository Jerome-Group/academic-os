export const title = "Scoped pinned document refresh";

export function state({ phase, changed, paths }) {
  if (phase === "Start") return "Awaiting refresh";
  if (phase === "Previewed")
    return changed
      ? "Previewed source changed"
      : "Exact historical document selected";
  if (phase === "BackedUp")
    return changed ? "Backed-up source changed" : "Original bytes backed up";
  if (phase === "Staged")
    return changed ? "Staged source changed" : "Replacement staged";
  if (phase === "Ready")
    return changed ? "Late edit before exchange" : "Source check passed";
  if (phase === "Exchanged")
    return changed ? "Competing bytes captured" : "Original bytes captured";
  if (phase === "Held")
    return paths.length
      ? "Published with recovery hold"
      : "Unpublished with recovery hold";
  if (phase === "Refused") return "Refresh refused";
  return "Selected copy updated and read back";
}

const labels = {
  Preview: "preview one historical cohort and path",
  SourceChanges: "source bytes change",
  VerifyAndBackup: "verify and retain the original",
  Stage: "record intent and stage verified bytes",
  CheckSource: "check original bytes again",
  Exchange: "exchange and retain the displaced copy",
  VerifyExchange: "verify publication and clear the hold",
  HoldConflict: "hold for recovery",
  Interrupt: "interrupt publication",
  Refuse: "refuse a stale source",
  Done: "finish",
};

export function step(action, from, to) {
  if (from.phase === "Exchanged" && to.phase === "Held")
    return labels.HoldConflict;
  return labels[action];
}
