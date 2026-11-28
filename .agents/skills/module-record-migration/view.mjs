export const title = "Module JSON record preview";

export function state({ phase, observation, entry }) {
  if (phase === "Starting") return "Awaiting Module preview";
  if (phase === "Observed") {
    if (observation === "Missing") return "No record found";
    if (observation === "Legacy") return "One supported YAML record found";
    if (observation === "Unreadable" || observation === "UnsafeValue")
      return "YAML record could not be projected";
    return "Existing JSON destination or selector found";
  }
  if (entry === "absent") return "Absence retained";
  if (entry === "refused") return "Record preview refused";
  return observation === "Legacy"
    ? "Candidate checksums returned"
    : "Candidate returned despite existing destination";
}

export function step(action) {
  if (action === "ObservePaths") return "inspect exact control paths";
  if (action === "PreviewRecord") return "report conversion result";
  return "preview exits";
}
