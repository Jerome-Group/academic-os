export const title = "Academic OS Finish";

export function state({ intent, record, task, kind, clock, problem }) {
  if (intent === "missing") return "Select the exact activity";
  if (task === "unknown") return "Unknown provider Task identity";
  if (task === "settled") {
    const slots = kind === "record" ? 0 : kind === "completed" ? 2 : 1;
    if (problem === "clock" || problem === "version")
      return "Native timing needs reconciliation";
    if (clock === 2 * slots) return "Required evidence recorded";
    if (problem === "manual") return "Manual placement needs approval";
    if (clock % 2) return "Exact native placement prepared";
    return "Task and record effects settled with timing pending";
  }
  if (task === "bound" || task === "armed") {
    if (problem === "snapshot") return "Bound Task preimage changed";
    return "Exact Task plan bound";
  }
  if (task === "known" || task === "verified")
    return "Exact Task readback required";
  if (record === "on-disk") return "Published record needs readback";
  if (record === "recorded") return "Numbered record verified";
  return "Intended work checkpointed";
}

export function step(action, from, to) {
  if (state(from) === state(to)) return null;
  return {
    Prepare: "persist intent",
    PublishRecord: "publish exact record bytes",
    ReadRecord: "resume and read original bytes",
    BindTask: "bind the exact Task plan",
    InterruptBeforeSend:
      to.task === "unknown"
        ? "park the unknown create"
        : "use the known Task identity",
    SendTask:
      to.task === "unknown"
        ? "park the unknown create"
        : "use the known Task identity",
    VerifyTask: "use the known Task identity",
    "ReadUnknownCreate(TRUE)": "reconcile with exact owner evidence",
    Settle:
      to.kind === "record"
        ? "settle record-only closeout"
        : "settle verified effects",
    "PrepareClock(FALSE)": "bind the native placement",
    PrepareApprovedClock: "bind with current explicit approval",
    WitnessClock:
      to.result === "applied"
        ? "witness the final interval"
        : "witness one slot and keep timing pending",
    Drift:
      to.problem === "manual"
        ? "observe a manual placement"
        : to.problem === "clock" || to.problem === "version"
          ? "detect an invalid or drifted clock"
          : "detect a stale Task preimage",
    ReopenNative:
      to.problem === "manual"
        ? "observe a manual placement on reopening"
        : "rebind the observed placement",
    Reconcile: "reconcile the exact evidence",
  }[action];
}
