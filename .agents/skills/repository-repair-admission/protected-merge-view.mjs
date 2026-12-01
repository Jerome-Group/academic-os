export const title = "Protected repository repair merge";

const phases = {
  published: "Exact reviewed repair published",
  observed: "Hosted protections observed",
  "merge-intent": "Protected squash merge eligible",
  "awaiting-checks": "Published repair retained",
};

export function state({ phase }) {
  return phases[phase];
}

export function step(action) {
  return {
    Observe: "read effective rules and exact-head checks",
    Decide: "check base, protection, required checks and conversations",
    Done: "end admission",
  }[action];
}
