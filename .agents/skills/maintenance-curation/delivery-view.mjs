export const title = "Morning Codex assignment delivery";

export function state({ phase, attempt, copies }) {
  if (phase === "Start") return "Awaiting Module attempt";
  if (phase === "Prepared")
    return attempt === "initial"
      ? "Initial work order prepared"
      : "Correction prepared";
  return copies === 1
    ? "Complete assignment delivered once"
    : "Assignment delivered twice";
}

const labels = {
  ChooseAttempt: "prepare the requested attempt",
  Dispatch: "start Codex with durable instructions",
  Done: "handoff complete",
};

export function step(action) {
  return labels[action];
}
