export const title = "Configured Module offering admission";

const admitted = {
  Tasks: "Task register may supply provider identity",
  Stage: "Private activation plan may be retained",
  Apply: "Existing plan may proceed to source validation",
};

export function state({ phase, route, termsAgree }) {
  if (phase === "Awaiting") return "Awaiting the configured Module";
  if (phase === "Observed")
    return termsAgree ? "Offering matches" : "Offering conflicts";
  if (phase === "Admitted") return admitted[route];
  return "Refused before provider or selector effects";
}

export const step = (action) =>
  ({
    Observe: "read the exact configured and record term",
    Decide: "check the offering",
    Done: "finish admission",
  })[action];
