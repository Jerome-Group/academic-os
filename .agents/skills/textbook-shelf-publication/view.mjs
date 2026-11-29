export const title = "Textbook Shelf publication and reconciliation";

export function state({ phase, canonical, retained, books, result }) {
  if (phase === "Prepared") return "Original index and separate proposal";
  if (phase === "Intent") return "Publication intent retained";
  if (phase === "Exchanged") return "Proposal canonical and original captured";
  if (phase === "Reported")
    return {
      Applied: "Applied from exact readback",
      Unapplied: "Unapplied from exact readback",
      Partial: "Partial evidence preserved",
    }[result];
  if (retained === "Changed") return "Captured original changed";
  if (canonical === "Proposal") return "Observe the exchanged pair";
  return books === "Stable"
    ? "Observe the original pair"
    : "Observe unfinished book work";
}

export const step = (action) =>
  ({
    SelectBookObservation: "record book evidence and intent",
    Exchange: "exchange index and proposal",
    Stop: "inspect the retained paths",
    ChangeCapture: "observe late owner edit",
    Reconcile: "return observed outcome",
    Done: "return the result",
  })[action];
