export const title = "Module verification kit";

export function state({
  phase,
  entry,
  fixture,
  acquired,
  authority,
  release,
  kit,
  runKit,
  driveAuthority,
}) {
  if (phase === "Observed") {
    if (entry === "synthetic" && fixture !== "installed")
      return "Caller names its own fixture";
    if (entry === "acquired" && acquired !== "matched")
      return "Held acquisition or scope differs";
    if (authority !== "generated") return "Snapshot has competing authorities";
    if (release !== "matching") return "Snapshot names a changed release";
    return entry === "acquired"
      ? "Held acquisition and release match"
      : "Installed fixture and release match";
  }
  if (phase === "KitRead")
    return kit === "matching"
      ? "Export matches the retained digest"
      : "Export has changed";
  if (phase === "DriveObserved") {
    if (entry === "acquired") return "Historical kit has structural scope";
    if (runKit !== "matching") return "Run packet names a different kit";
    return driveAuthority === "installed"
      ? "Detached execution authority present"
      : "Detached execution authority unavailable";
  }
  return {
    Requested: "Compilation requested",
    Compiled: "Structural kit returned",
    Healthy: "Structure confirmed",
    Executed: "Shared checks invoked",
    Refused: "Request refused",
  }[phase];
}

export const step = (action) =>
  ({
    ObserveInputs: "check snapshot authority",
    Compile: "return compilation result",
    ObserveKit: "read extracted files",
    InspectKit: "return structural result",
    ObserveDrive: "check run packet and fixed owner",
    Drive: "dispatch detached checks",
    Done: "return outcome",
  })[action];
