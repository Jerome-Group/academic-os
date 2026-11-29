export const title = "Missing learning workspace controls";
const labels = {
  Requested: "Exact staged workspace requested",
  Owned: "Module owner held",
  Retained: "Unchanged target and durable intent",
  Created: "Missing entry created exclusively",
  Claimed: "Created identity retained",
  Cleaned: "Owned aliases removed",
  Interrupted: "Process interrupted",
  Verified: "Workspace reread and receipt retained",
  Refused: "Changed or unclaimed entry preserved",
};
export const state = ({ phase }) => labels[phase];
export const step = (action) =>
  ({
    Own: "acquire shared Module ownership",
    Change: "a planned path or authority changes",
    Retain: "retain exact intent after preflight",
    Create: "create the absent destination",
    Claim: "retain the created identity",
    Interrupt: "process exits",
    Resume: "retry with durable claim",
    Refuse: "preserve and refuse",
    AliasChange: "an alias is replaced before cleanup",
    LateChange: "a preserved entry changes before final readback",
    Cleanup: "remove only verified owned aliases",
    LateRefuse: "withhold completion and preserve changed state",
    Reread: "verify preserved entries and created bytes",
    Done: "return",
  })[action];
