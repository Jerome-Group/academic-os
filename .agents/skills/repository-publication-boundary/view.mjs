export const title = "Distributed TeX publication boundary";

const placements = {
  distributed: "Exact distributed path",
  neighbor: "Neighboring TeX path",
  module: "Module directory",
};

export function state({
  phase,
  placement,
  courseworkMatch,
  credentialMatch,
  academic,
  secret,
}) {
  if (phase === "Pending") return "Awaiting candidate";
  if (phase === "Observed") return placements[placement];
  if (academic && secret) return "Both violations reported";
  if (academic) return "Academic content reported";
  if (secret) return "Credential reported";
  return courseworkMatch || credentialMatch
    ? "Matched content missed"
    : "Candidate passes";
}

export const step = (action) =>
  ({
    Observe: "read path and bytes",
    Classify: "report violations",
    Done: null,
  })[action];
