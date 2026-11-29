export const title = "Research seed manifest intake";

export function state({ phase, manifest, source, admitted }) {
  if (phase === "Pending") return "Awaiting manifest";
  if (phase === "Settled") {
    return admitted ? "Bytes admitted to seed planning" : "Intake refused";
  }
  if (phase === "Parsed") {
    return {
      Ambiguous: "Ambiguous or unsupported manifest",
      V1: "Version 1 policy selected",
      V2: "Version 2 policy selected",
    }[manifest];
  }
  return {
    Unavailable: "Source unavailable",
    Changed: "Source digest differs",
    Exact: "Source bytes match expected digest",
  }[source];
}

export const step = (action) =>
  ({
    ReadManifest: "parse strict JSON",
    ReadSource: "read the ordinary materialized source",
    Admit: "admit the verified bytes",
    Refuse: "withhold intake",
    Done: "return",
  })[action];
