const phases = {
  ready: "Ready",
  observed: "Bundle and head observed",
  written: "Generation selected",
  refused: "Publication refused",
};

export const title = "Initial generated Contract 9 publication";
export const state = (value) => phases[value.phase];
export function step(action, _, to) {
  if (action === "Observe")
    return "Check exact heads and any required native evidence";
  if (action === "Settle")
    return to.phase === "written"
      ? "Select complete generation"
      : "Refuse request";
  if (action === "Done") return null;
  throw new Error(`Unknown publication action: ${action}`);
}
