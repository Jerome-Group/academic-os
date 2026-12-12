export const title = "Calendar promotion completion";
export const state = (v) =>
  ({
    assess: "Assess approved plan",
    journal: "Provider effect verified",
    refresh: v.receipt ? "Receipt retained" : "Receipt missing",
    finish:
      v.operation === "cancel"
        ? v.tombstone
          ? "Mirror contains exact cancellation tombstone"
          : "Mirror missing exact cancellation tombstone"
        : v.mirror
          ? "Mirror contains verified event"
          : "Mirror missing verified event",
    promoted: v.receipt ? "Promoted" : "Promoted without receipt",
    blocked: v.receipt
      ? "Blocked with receipt retained"
      : "Blocked with receipt missing",
  })[v.phase];
export function step(a, _from, to) {
  if (a === "Finish") {
    const evidence =
      to.operation === "cancel" ? "cancellation tombstone" : "verified event";
    const observed = to.operation === "cancel" ? to.tombstone : to.mirror;
    if (!to.success) return `block while ${evidence} is missing`;
    return observed
      ? `complete after ${evidence} readback`
      : `complete without ${evidence}`;
  }
  return (
    {
      Write:
        to.operation === "cancel"
          ? "verify or recover exact cancellation"
          : "verify or recover stable event",
      Journal: to.receipt ? "append receipt once" : "skip receipt append",
      Refresh: "refresh owned mirror",
      Retry: "retry approved proposal",
      Done: "retain result",
    }[a] ?? a
  );
}
