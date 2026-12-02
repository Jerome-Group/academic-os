import { qualifyVerificationAcquisition } from "../controls-publication/verification-acquisition.js";
import { loadQualifiedVerificationAdmission } from "./module-verification-qualified-admission.js";

export function loadAcquiredVerificationAdmission(input: unknown) {
  return loadQualifiedVerificationAdmission(
    input,
    qualifyVerificationAcquisition,
  );
}
