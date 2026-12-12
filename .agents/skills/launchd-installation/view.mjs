export const title = "LaunchAgent replacement";

const phases = {
  Installed: "Prior job installed",
  WriteFailed: "Replacement plist write failed",
  RestartingPrior: "Registering the prior job",
  RestartFailed: "Prior bootstrap failed, plist preserved",
  Replaced: "Replacement registered",
  Restored: "Prior job registered again",
  Preserved: "Prior plist preserved",
};

export function state({ phase, oldVisible, recoveryVacancyUnconfirmed }) {
  if (phase === "Unloading")
    return oldVisible ? "Waiting for prior job" : "Label vacant";
  if (phase === "Written")
    return oldVisible
      ? "Plist replaced too soon"
      : "Replacement plist installed";
  if (phase === "Recovery")
    return recoveryVacancyUnconfirmed
      ? "Prior plist restored, vacancy unconfirmed"
      : "Prior plist restored, label vacant";
  return phases[phase];
}

export const step = (action, from, to) =>
  ({
    RequestUnload: "request bootout",
    ObserveAbsence: "confirm old job removed",
    RetainOld: "stop without replacing",
    WriteReplacement: "install the replacement plist",
    WriteFailure: "retain existing plist after write failure",
    BootstrapSuccess: "register the replacement",
    BootstrapFailure: "restore prior plist after failure",
    RefuseRecovery: "refuse bootstrap while vacancy is unconfirmed",
    RestartPrior:
      from.phase === "WriteFailed"
        ? "bootstrap the existing prior plist"
        : "bootstrap the restored prior plist",
    ObservePriorBootstrap:
      to.phase === "Restored"
        ? "prior job is registered"
        : "report failed prior bootstrap",
    Done: null,
  })[action];
