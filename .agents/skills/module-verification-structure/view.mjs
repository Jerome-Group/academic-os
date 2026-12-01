export const title = "Synthetic verification kit";

export function state({ phase, fixture, authority, release, kit }) {
  if (phase === "Observed") {
    if (fixture !== "installed") return "Caller names its own fixture";
    if (authority !== "generated") return "Snapshot has competing authorities";
    if (release !== "matching") return "Snapshot names a changed release";
    return "Installed fixture and release match";
  }
  if (phase === "KitRead")
    return kit === "matching"
      ? "Export matches the retained digest"
      : "Export has changed";
  return {
    Requested: "Compilation requested",
    Compiled: "Structural kit returned",
    Healthy: "Structure confirmed",
    Refused: "Request refused",
  }[phase];
}

export const step = (action) =>
  ({
    ObserveInputs: "check installed authority",
    Compile: "return compilation result",
    ObserveKit: "read extracted files",
    InspectKit: "return structural result",
    Done: "return outcome",
  })[action];
