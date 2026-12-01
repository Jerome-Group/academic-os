import { digest, sha256 } from "../controls/canonical-json.js";

const syntheticVerificationPreferences =
  "Synthetic verification preferences. Keep original evidence. Reviews remain unofficial. Preserve uncertainty and source allocation.\n";
const syntheticVerificationProcedures = [
  {
    moduleCode: "SY1001",
    bindingId: "synthetic-verification-algebra-1",
    source:
      "Synthetic algebra procedure. Revision covers one declared topic, reads the exact question and attempt, records mathematical assumptions and verifies any native note separately. No teaching or provider effect.\n",
  },
  {
    moduleCode: "SY1002",
    bindingId: "synthetic-verification-communication-1",
    source:
      "Synthetic communication procedure. Revision covers one declared topic and records source-led qualitative reflection. Respect grammar exclusion. No teaching or provider effect.\n",
  },
];
const syntheticVerificationProcedureBindings =
  syntheticVerificationProcedures.map((value) => ({
    bindingId: value.bindingId,
    moduleCode: value.moduleCode,
    procedureSha256: sha256(Buffer.from(value.source)),
    revisionRule: "single-topic-revision" as const,
    sharedId: "synthetic-verification-preferences",
    sharedVersion: "1",
    sharedSha256: sha256(Buffer.from(syntheticVerificationPreferences)),
    local: "absent" as const,
    revisionOutput: "not-required" as const,
    scope: "generated-control-evidence-only" as const,
  }));

export const syntheticVerificationActivityRegistry = {
  bindings: syntheticVerificationProcedureBindings,
  digest: digest(syntheticVerificationProcedureBindings),
};
