export const title = "Learning Source Map authority";
export const state = ({ phase, authority, selected, route }) => {
  if (phase === "Awaiting") return "Awaiting a Module";
  if (phase === "Observed")
    return authority === "selected"
      ? `Selected Source Map ${selected}`
      : authority === "legacy"
        ? "Legacy controls observed"
        : "Native authority observed";
  return {
    refused: "Module refused without fallback",
    legacy: "Assess legacy Source Map",
    selected: "Assess ordered selected Source Map",
    "selected-absent": "Report absent selected Source Map",
  }[route];
};
export const step = (action) =>
  ({
    Observe: "observe controls and exact selection",
    Report: "choose the admitted read route",
    Done: "return Module outcome",
  })[action];
