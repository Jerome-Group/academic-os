export const title = "Frozen evaluation invocation";

const labels = {
  Frozen: "Evaluation authority frozen",
  Prepared: "Launch identity fixed",
  ReadsBound: "Actual reads bind the launch",
  ContextBound: "Context records exact outcomes",
  Completed: "Completed invocation binds the context",
  IdentityVerified: "Context matches the launch",
  ReceiptVerified: "Trial receipt matches its bindings",
  Verified: "Evidence closure verified",
  Refused: "Evidence closure refused",
};

export function state({ phase, identity, receipt, checkers }) {
  const label = labels[phase];
  if (identity === "substituted") return `${label} with a substituted identity`;
  if (receipt === "incomplete")
    return `${label} with incomplete receipt evidence`;
  if (checkers === "outcome-only")
    return `${label} with unbound checker outcomes`;
  return label;
}

export const step = (action) =>
  ({
    Prepare: "derive the launch identity",
    RecordReads: "retain exact tool reads",
    RecordContext: "retain the context",
    SealCompletion: "bind all completed evidence",
    CheckIdentity: "verify context against the launch",
    CheckReceipt: "verify retained receipt evidence",
    CheckFixedCases: "verify frozen checker evidence",
    Done: "return the outcome",
  })[action];
