export const title = "Repository YAML formatting";

export function state({ phase, firstChanged }) {
  switch (phase) {
    case "Ready":
      return "YAML format requested";
    case "PlannedFirst":
      return firstChanged
        ? "First file changed before validation"
        : "First file ready to format";
    case "Validated":
      return "All files validated";
    case "Refused":
      return firstChanged
        ? "Stopped after changing first file"
        : "Stopped with files preserved";
    default:
      return "Formatting applied";
  }
}

export function step(action) {
  if (action === "PlanFirstFile") return "inspect first YAML file";
  if (action === "ValidateRest") return "validate remaining YAML files";
  if (action === "ApplyBatch") return "replace formatted files";
  return "format command exits";
}
