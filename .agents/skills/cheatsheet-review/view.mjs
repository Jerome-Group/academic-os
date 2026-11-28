export const title = "Cheatsheet release review";
const checkLabels = {
  sources: "check methods and priorities",
  fit: "check measured layout",
  driver: "run the Module verification skill",
  formal: "check this sheet's statechart",
  color: "inspect color",
  grayscale: "inspect grayscale",
};
export function state({ phase, pdf, checked, reviewed }) {
  if (phase === "Passed") {
    return reviewed === pdf ? "Review recorded" : "Older review recorded";
  }
  if (phase === "Frozen") return "PDF frozen";
  if (checked.length === Object.keys(checkLabels).length)
    return "Draft checked";
  if (checked.length) return "Checks in progress";
  return "Draft needs checks";
}
export function step(action, from, to) {
  const inspected = to.checked.find((check) => !from.checked.includes(check));
  if (inspected) {
    return checkLabels[inspected];
  }
  return {
    Revise: "edit and rebuild",
    Freeze: "freeze the PDF",
    Accept: "record review",
    Done: "finish",
  }[action];
}
