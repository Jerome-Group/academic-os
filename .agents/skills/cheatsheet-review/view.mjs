export const title = "Cheatsheet release review";
const checkLabels = {
  sources: "check methods and priorities",
  fit: "check measured layout",
  build: "verify the isolated build",
  color: "inspect color",
  grayscale: "inspect grayscale",
};
export function state({ phase, pdf, checked, reviewed }) {
  if (phase === "Passed") {
    return reviewed === pdf ? "Review recorded" : "Older review recorded";
  }
  if (phase === "Draft") return "Draft";
  if (checked.length === Object.keys(checkLabels).length)
    return "Review checks complete";
  if (checked.length) return "Checks in progress";
  return "PDF frozen";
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
