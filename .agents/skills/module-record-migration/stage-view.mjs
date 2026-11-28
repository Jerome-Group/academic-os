export const title = "Private Textbook Register staging";

const retained = [
  "No records written",
  "Intent retained",
  "Original retained",
  "Candidate retained",
];

export function state({ phase, source, artifacts }) {
  if (phase === "Own")
    return [
      "Staging",
      source === "expected"
        ? retained[artifacts.length]
        : "Source changed before receipt",
    ];
  if (phase === "Observe") return "Inspect source and destination";
  if (phase === "Interrupted") return "Interrupted with retained prefix";
  if (phase === "Staged") return "Read back completed stage";
  if (phase === "Refused") return "Stage refused";
  return "Awaiting stage request";
}

const labels = {
  Observe: "observe expected source and destination",
  Admit: "confirm scope and claim write ownership",
  RefuseAdmission: "refuse stale or unsafe input",
  WriteIntent: "preserve exact preview binding",
  WriteOriginal: "preserve original YAML bytes",
  WriteCandidate: "preserve canonical JSON bytes",
  SourceChange: "source changes or competing JSON appears",
  Interrupt: "process stops",
  WriteReceipt: "bind the current source and complete",
  RefuseStale: "refuse changed source",
  Done: "command exits",
};

export function step(action) {
  return labels[action];
}
