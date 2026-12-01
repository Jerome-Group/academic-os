export const title = "LaunchAgent replacement";

const phases = {
  Installed: "Prior job installed",
  Replaced: "Replacement registered",
  Restored: "Prior job registered again",
  Preserved: "Prior plist preserved",
};

export function state({ phase, oldVisible, candidateVisible }) {
  if (phase === "Unloading")
    return oldVisible ? "Waiting for prior job" : "Label vacant";
  if (phase === "Written")
    return oldVisible
      ? "Plist replaced too soon"
      : "Replacement plist installed";
  if (phase === "Recovery")
    return candidateVisible
      ? "Prior plist restored, label occupied"
      : "Prior plist restored, label vacant";
  return phases[phase];
}

export const step = (action) =>
  ({
    RequestUnload: "request bootout",
    ObserveAbsence: "confirm old job removed",
    RetainOld: "stop without replacing",
    WriteReplacement: "install the replacement plist",
    BootstrapSuccess: "register the replacement",
    BootstrapFailure: "restore prior plist after failure",
    Recover: "register prior job only if vacant",
    Done: null,
  })[action];
