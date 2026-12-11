export const title = "Protected repository repair merge";

const phases = {
  published: "Exact reviewed repair published",
  observed: "Protected policy and local proof observed",
  "merge-intent": "Protected squash merge eligible",
  "awaiting-checks": "Published repair retained",
};

export function state({ phase }) {
  return phases[phase];
}

export function step(action) {
  return {
    Observe: "read protection, run exact local proof and recheck authority",
    Decide: "check base, required checks, proof and conversations",
    Done: "end admission",
  }[action];
}
