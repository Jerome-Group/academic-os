export const title = "Calendar promotion completion";
export const state = (v) =>
  ({
    assess: "Assess approved plan",
    journal: "Provider effect verified",
    refresh: v.receipt ? "Receipt retained" : "Receipt missing",
    finish: v.mirror
      ? "Mirror contains verified effect"
      : "Mirror missing verified effect",
    promoted: v.receipt ? "Promoted" : "Promoted without receipt",
    blocked: v.receipt
      ? "Blocked; receipt retained"
      : "Blocked; receipt missing",
  })[v.phase];
export const step = (a, _from, to) =>
  ({
    Write: "accept or recover stable event",
    Journal: to.receipt ? "append receipt once" : "skip receipt append",
    Refresh: "refresh owned mirror",
    Finish: "check mirror before completion",
    Retry: "retry approved proposal",
    Done: "retain result",
  })[a] ?? a;
