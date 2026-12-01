export const title = "Contract rule evidence selection";

export function state({
  profile,
  phase,
  selected,
  observed,
  testsPassed,
  result,
}) {
  if (phase === "Ready") return `${profile} requested`;
  if (phase === "Selected") {
    if (profile === "Coverage")
      return selected.length === 2
        ? "Evidence producers selected"
        : "Producer omitted";
    return selected.length === 3
      ? "Full inventory selected"
      : "Full inventory narrowed";
  }
  if (phase === "Reported")
    return result === "passed"
      ? "Rule coverage passed"
      : "Rule coverage failed";
  if (!testsPassed) return "A compiled test failed";
  if (observed.includes("unexpected-rule"))
    return "Unexpected evidence recorded";
  return observed.length === 2
    ? "Exact evidence recorded"
    : "Required evidence missing";
}

export function step(action) {
  if (action === "SelectTests") return "select compiled tests";
  if (action === "RunTests") return "run selected tests";
  if (action === "Report") return "check rule evidence";
  return "done";
}
