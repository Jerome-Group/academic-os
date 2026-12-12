export const title = "Native copy admission and recovery";

const names = {
  preflight: "Checking copy headroom",
  "capacity-refused": "Copy deferred for capacity",
  checked: "Complete recovery space reserved",
  "intent-durable": "Original source access times durable",
  "access-time-changed": "Current access time changed before the seal",
  "source-mismatch": "Source representation differs from the intent",
  "source-rejected": "Changed source refused before staging",
  stage: "Staged destination reserved",
  "source-sealed": "Source representation sealed",
  copied: "Payload copied",
  preserved: "Destination representation verified",
  retained: "Interrupted attempt retained",
  "promotion-intent": "Promotion intent durable",
  "bridge-intent": "Rename intent durable",
  relocated: "Rename reached an endpoint",
  observed: "Owned final identity verified",
  "one-parent": "One parent synced",
  "both-parents": "Both parents synced",
  "receipt-owned": "Physical receipt owned",
  settled: "Receipt settled",
  "destination-checked": "Promoted payload verified",
  admitted: "Copy admitted",
};

export function state(value) {
  if (value.phase === "relocated" && value.endpoint === "matching-foreign")
    return "Foreign replacement at final name";
  if (
    value.phase === "observed" &&
    value.acceptedEndpoint === "matching-foreign"
  )
    return "Foreign replacement accepted";
  if (value.phase === "admitted" && !value.receiptSettled)
    return "Copy admitted before settlement";
  return names[value.phase];
}

const labels = {
  FreezeIntent: "retain original access times in the intent",
  Reserve: "reserve the stage",
  SpendOptional: "spend an optional allowance",
  Retain: "keep the interrupted attempt",
  NextAttempt: "retry within the original allowance",
  Relocate: "rename the owned envelope",
  ForeignReplacement: "matching bytes replace the envelope",
  ReleaseOwner: "release the owner",
  AcquireOwner: "reacquire the owner",
  ObserveFinal: "verify the final identity",
  ParentBarrier: "sync a parent directory",
  SettleReceipt: "settle the owned receipt",
  CheckFinalDestination: "check the promoted payload",
  Admit: "return the admitted source",
};

export function step(rawAction, _from, to) {
  const action = rawAction.split("(")[0];
  if (action === "CheckHeadroom") return names[to.phase];
  if (action === "RecheckHeadroom") return "retry the capacity check";
  if (action === "Step") return names[to.phase];
  if (action === "ReleaseOwner" && to.phase === "settled")
    return "owner release requires a fresh check";
  if (action === "ObserveUnsealedSource") return names[to.phase];
  if (action === "RecheckUnsealedSource")
    return to.phase === "intent-durable"
      ? "reconstruct and verify the original source digest"
      : "refuse before reserving the stage";
  return labels[action] ?? null;
}
