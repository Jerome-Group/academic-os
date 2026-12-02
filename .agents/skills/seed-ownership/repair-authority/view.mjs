export const title = "Direct repair authority and settlement";

const names = {
  plan: "Saved plan ready",
  "resolve-root": "Exact plan accepted",
  "module-owner": "Acquiring repair owners for the pinned root",
  "owner-root": "Acquiring repair owners for the pinned root",
  "change-set-owner": "Acquiring repair owners for the pinned root",
  admission: "Acquiring repair owners for the pinned root",
  "admission-read": "Initial authority observed",
  recovery: "Recovery lookup ready",
  "recovery-write": "Authority and parent observed before recovery write",
  "recovery-read": "Verifying recovery",
  operation: "Repair operation pending",
  "operation-read": "Authority and destination observed for this operation",
  "final-recovery": "Reverifying recovery",
  "audit-source": "Reverifying recovery",
  audit: "Checking bound legacy inventory",
  "drive-conformed": "Checking bound legacy inventory",
  "drive-rechecked": "Provider inventory still matches audit",
  "settlement-read": "Final Drive and mount observed",
  refused: "Repair refused",
  complete: "Repair verified",
};

export function state({ s }) {
  if (!s.freshAtRecoveryWrites) return "Recovery write used stale authority";
  if (!s.pinnedAtRecoveryWrites) return "Recovery write used a replaced root";
  if (!s.boundAtRecoveryWrites) return "Recovery write used an unbound parent";
  if (!s.safeAtEachOperation) return "Repair wrote to an unsafe destination";
  if (s.phase === "recovery") {
    if (!s.exact) return "Recovery begun without an exact plan";
    if (!s.legacyAtRecovery)
      return "Recovery begun after unsupported authority";
    if (!s.moduleOwner || !s.changeSetOwner)
      return "Recovery begun without both owners";
  }
  if (s.phase === "final-recovery") {
    if (!s.freshAtEachOperation) return "Second operation used stale authority";
    if (!s.pinnedAtEachOperation)
      return "Second operation used a replaced root";
  }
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
  if (action === "AcquireModuleOwner" && !s.moduleOwner)
    return "continue without the shared Module owner";
  if (action === "ConfirmSettlement")
    return s.appended ? "record completion" : "report current verification";
  return {
    CheckPlan: "verify saved plan",
    PinRoot: "pin the configured Module root",
    AcquireModuleOwner: "acquire the shared Module owner",
    ConfirmOwnedRoot: "recheck the pinned root",
    AcquireChangeSetOwner: "acquire the change-set owner",
    ObserveAdmission: "read current authority",
    BeginRecovery: "start or resume recovery",
    ObserveRecoveryWrite: "refresh authority and parent after an empty lookup",
    ApplyRecoveryWrite: "create or copy recovery item",
    ReadCompleted: "verify an existing receipt",
    VerifyRecovery: "verify recovery",
    CheckRecoveryInventory: "match the inventory observed at admission",
    ObservePendingOperation: "recheck the root, authority and destination",
    ApplyOperation: "apply one approved operation",
    ReverifyRecovery: "reverify recovery",
    ObserveAuditSource: "bind the combined inventory",
    AuditDrive: "audit the bound Drive inventory",
    RecheckDrive: "re-read Drive",
    ObserveSettlement: "re-read Drive and the mount",
  }[action];
}
