const phases = {
  empty: "No candidate reservation",
  reserved: "Candidate reservation durable",
  claimed: "Empty scaffold claimed",
  promoted: "Claim promoted",
  settled: "Candidate admitted and repeatable",
};

const actions = {
  Acquire: "Acquire the attested owner",
  Release: "Release the held owner and preserve completed records",
  ReplaceSource: "The admitted source identity changes",
  MiscountPrefix: "The ledger count does not match its bytes",
  OccupyTarget: "A foreign scaffold occupies the destination",
  Reserve: "Reserve the fixed candidate under the held owner",
  Claim: "Record the exact empty scaffold claim",
  Promote: "Exclusively promote the owned scaffold",
  Settle: "Admit the candidate after readback",
};

export const title = "Generated candidate in an enrolled catalog";
export const colors = { pending: "orange", settled: "teal", refused: "tan" };

export function state(v) {
  if (v.sourceEffect) return "Effect after a stale source or journal fence";
  if (v.foreignEffect) return "Effect against a foreign candidate";
  if (v.target === "foreign") return "Refusal with unclaimed occupation";
  if (v.source !== "admitted" || v.prefix !== "exact")
    return "Refusal with stale source or journal fence";
  return phases[v.phase];
}

export function group(v) {
  if (v.source !== "admitted" || v.prefix !== "exact" || v.target === "foreign")
    return "refused";
  return v.phase === "settled" ? "settled" : "pending";
}

export function step(action) {
  return actions[action] ?? null;
}
