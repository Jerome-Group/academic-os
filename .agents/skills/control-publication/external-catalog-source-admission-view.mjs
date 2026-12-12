export const title = "Bind a catalog policy and admit one source";

export function state(v) {
  if (v.copied) return "Source admitted";
  if (v.scope !== "exact") return "Policy blocked by changed inputs";
  if (!v.selected)
    return v.checked ? "Registration and slot checked" : "Awaiting policy";
  if (v.prefix !== "exact") return "Acquisition blocked by stale ledger";
  return v.planned ? "Acquisition planned" : "Policy selected";
}

const steps = {
  CheckPolicyInputs: "Owner checks policy inputs",
  ReplaceBetweenObservations: "A checked input changes",
  Release: "Owner releases without selecting",
  SelectPolicy: "Owner consumes the same observations",
  PlanAcquisition: "Planner binds ledger prefix",
  DriftPrefix: "Ledger changes before admission",
  Admit: "Writer verifies the planned prefix and copies the source",
};

export const step = (action) => steps[action] ?? null;
