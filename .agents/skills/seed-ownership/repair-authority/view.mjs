export const title = "Direct repair authority and settlement";

const names = {
  plan: "Saved plan ready",
  admission: "Exact plan accepted",
  "admission-read": "Initial authority observed",
  recovery: "Recovery begun",
  "mutation-read": "Authority rechecked after recovery",
  "audit-source": "Ready to verify repair",
  audit: "Legacy inventory supplied to conformance",
  "drive-conformed": "Drive conformance passed",
  "drive-rechecked": "Provider inventory still matches audit",
  "settlement-read": "Final Drive and mount observed",
  refused: "Repair refused",
  complete: "Repair verified",
};

export function state({ s }) {
  if (s.phase === "recovery" && !s.exact)
    return "Recovery begun without an exact plan";
  if (s.phase === "recovery" && !s.legacyAtEachEffect)
    return "Recovery begun after unsupported authority";
  if (s.phase === "complete") {
    if (s.finalDrive !== "audited") return "Changed Drive inventory accepted";
    if (s.finalMount !== "legacy")
      return "Unsupported mounted authority accepted";
    if (s.mode === "completed-replay") return "Existing receipt verified";
  }
  return names[s.phase];
}

export function step(action, _from, { s }) {
  if (action === "Done") return null;
  if (s.phase === "refused") return "refuse";
  if (action === "CheckPlan" && !s.exact) return "accept inconsistent plan";
  if (action === "ConfirmSettlement")
    return s.appended ? "record completion" : "report current verification";
  return {
    CheckPlan: "verify saved plan",
    ObserveAdmission: "read current authority",
    BeginRecovery: "start or verify recovery",
    ReadCompleted: "verify an existing receipt",
    ObserveBeforeMutation: "re-read authority",
    ApplyMutation: "apply an approved change",
    ObserveAuditSource: "bind the combined inventory",
    AuditDrive: "audit the bound Drive inventory",
    RecheckDrive: "re-read Drive",
    ObserveSettlement: "re-read Drive and the mount",
  }[action];
}
