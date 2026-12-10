export const title = "Research project NTULearn ownership";

export function state({ phase, definition, mirror, admitted }) {
  if (phase === "Pending") return "Awaiting project controls";
  if (phase === "Declared") return "Definition observed";
  if (phase === "Observed") return "Mirror entry observed";
  if (!admitted) return "Mirror refused";
  if (mirror === "Absent") return "No mirror present";
  if (definition !== "Bound") return "Unowned mirror admitted";
  return mirror === "Directory"
    ? "Optional mirror admitted"
    : "Unsafe mirror admitted";
}

export const step = (action) =>
  ({
    ReadDefinition: "validate closed Definition and configured identity",
    ObserveMirror: "inspect exact mirror path and entry kind",
    Settle: "evaluate mirror ownership",
    Done: "return audit finding",
  })[action];
