const phases = {
  ready: "Ready",
  observed: "Archive and detached review observed",
  projected: "Unadmitted records projected",
  refused: "Qualification refused",
};

export const title = "Archived Context qualification";
export const state = (value) => phases[value.phase];
export function step(action, from, to) {
  if (action === "Observe") return "Observe sealed request";
  if (action === "Qualify")
    return to.phase === "projected"
      ? "Archive, Definition and review agree"
      : "A qualification check fails";
  if (action === "Done") return null;
  throw new Error(`Unknown Archived Context action: ${action}`);
}
