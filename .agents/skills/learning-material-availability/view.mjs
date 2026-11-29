export const title = "Teaching source availability";

const reported = {
  invalid: "Invalid Source Map reported",
  available: "Ordinary file reported available",
  "not-file": "Wrong file kind reported",
  missing: "Missing reference reported",
  unavailable: "Reference left unavailable",
};

export function state({ phase, sourceValid, complete, entry, availability }) {
  if (phase === "Awaiting") return "Awaiting Source Map and inventory";
  if (phase === "Reported") return reported[availability];
  if (!sourceValid) return "Source Map refused";
  if (entry === "file") return "Expected file observed";
  if (entry === "other") return "Different file kind observed";
  return complete
    ? "Reference absent from complete inventory"
    : "Reference absent from partial inventory";
}

export const step = (action) =>
  ({
    Observe: "observe inputs",
    Report: "classify the reference",
    Done: "return the result",
  })[action];
