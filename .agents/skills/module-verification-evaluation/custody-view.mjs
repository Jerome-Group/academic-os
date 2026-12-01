export const title = "Installed evaluation custody";
export const state = ({ phase, status }) => {
  if (phase === "closed")
    return status === "accepted" ? "Accepted custody" : "Custody refused";
  return {
    open: "Inspect installed release",
    "validate-evidence": "Read fixed evidence",
    "recheck-release": "Confirm current release",
    "recheck-selector": "Confirm current selector",
    report: "Return custody status",
  }[phase];
};
export const step = (action) =>
  ({
    ReadRelease: "observe installed runtime",
    ValidateEvidence: "bind selector and evidence",
    RecheckRelease: "read release again",
    RecheckSelector: "read selector again",
    Report: "report fixed custody",
    ReplaceRelease: "release changes",
    ReplaceSelector: "selector changes",
    Done: "return result",
  })[action];
