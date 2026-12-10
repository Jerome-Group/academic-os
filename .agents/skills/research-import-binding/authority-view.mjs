export const title = "Research metadata authority";
export function state({ phase, selected }) {
  if (phase === "Pending") return "Awaiting controls";
  if (phase === "Observed") return "Canonical Definition observed";
  return {
    JSON: "JSON controls selected",
    YAML: "Retained YAML controls selected",
    Refused: "Invalid canonical authority refused",
  }[selected];
}
export const step = (action) =>
  ({
    Observe: "observe canonical Definition and staged registers",
    Select: "select by canonical Definition presence and validity",
    Done: "return exact authority digest and paths",
  })[action];
