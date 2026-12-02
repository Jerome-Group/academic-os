export const title = "Full verification stage deadlines";

export function state({ phase, seedStarted, journeyStarted }) {
  if (phase === "rule-coverage") return "Rule coverage running";
  if (phase === "seed") return "Seed verification next";
  if (phase === "journey") {
    return seedStarted
      ? "Cheatsheet journey next"
      : "Seed verification lost its window";
  }
  if (seedStarted && journeyStarted) return "Every window was available";
  return "A verification window was lost";
}

const steps = {
  FinishRules: "rule coverage settles",
  RunSeed: "give seed verification its window",
  RunJourney: "give the cheatsheet journey its window",
};

export function step(action) {
  return steps[action] ?? null;
}
