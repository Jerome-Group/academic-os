export const title = "Canonical Context conformance";
export function state(value) {
  if (value.phase === "observed") return "Controls observed";
  if (value.structuralAudit)
    return "Mounted structure reported with partial coverage";
  if (value.scopedContext) return "Selected Terms and Decisions reported";
  return "Existing Context applicability";
}

export function step(action, _, to) {
  if (action === "Report") {
    if (to.structuralAudit) return "Report mounted path findings";
    return to.scopedContext
      ? "Report scoped Context conformance"
      : "Keep existing behavior";
  }
  if (action === "Done") return null;
  throw new Error(`Unknown Context action: ${action}`);
}
