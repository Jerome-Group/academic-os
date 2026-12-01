import type { WireAction } from "../controls/generated/module-verification-1.js";
import { compileModuleVerification } from "../controls/module-verification.js";
import { loadVerificationAdmission } from "./compile.js";
import {
  malformed,
  parseVerification,
  requireBinding,
  valueBinding,
  VerificationFailure,
} from "./packets.js";

export function admitVerificationRun(input: unknown) {
  const request = parseVerification<WireAction>(input, "WireAction");
  if (request.action !== "run")
    malformed("Expected a Module verification run.");
  const admission = loadVerificationAdmission(request.snapshot);
  const compiled = compileModuleVerification(admission);
  if (compiled.kind === "refused")
    throw new VerificationFailure(compiled.refusal);
  if (compiled.kind !== "compiled")
    malformed("The run has no current compiled kit.");
  requireBinding(
    "current verification kit",
    valueBinding(compiled.kit),
    valueBinding(request.kit),
    "stale-input",
  );
  if (request.reviews.length !== 0)
    malformed(
      "This runtime requires independently admitted review context for review packets.",
    );
  return { ...admission, kit: compiled.kit, reviews: request.reviews };
}
