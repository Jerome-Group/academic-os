export const title = "Paper mirror and Module filing";
export function state({ phase, cover, saved, objects, published }) {
  if (phase === "Cover" && (!cover || saved > 0))
    return "Hold or already filed";
  if (phase === "Inventory" && objects > published)
    return "Verified object available";
  return {
    Mirror: "Local mirror",
    Inventory: "Compare inventories",
    Checking: "Recheck source and copies",
    Cover: "Printed cover agrees",
    Pending: "Write PDF and records",
    Resume: "Reconcile journal",
  }[phase];
}
export function step(action) {
  return {
    Scan: "refresh",
    Fetch: "receive missing bytes",
    Reuse: "verify again",
    Stop: "keep last edition",
    Publish: "publish complete index",
    Open: "read locally",
    Hold: "preserve existing work",
    Prepare: "record intent",
    Recover: "interruption",
    Finish: "verify once",
  }[action];
}
