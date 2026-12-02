import { isRecord } from "../conformance/value-shape.js";
import { compileModuleVerification } from "../controls/module-verification.js";
import type { qualifyVerificationAcquisition } from "../controls-publication/verification-acquisition.js";
import { executeVerificationRun } from "../module-verification/execute-run.js";
import {
  type Binding,
  malformed,
  readJson,
  requireBinding,
  verificationProblem,
  VerificationFailure,
} from "../module-verification/packets.js";
import { readVerificationInput } from "../module-verification/read-input.js";
import { InstalledVerificationReleaseOwner } from "../module-verification/release.js";
import { verificationFailed } from "../module-verification/verification-report.js";
import { loadQualifiedVerificationAdmission } from "./module-verification-qualified-admission.js";

export async function runEnrolledVerificationEntry(input: {
  action: "compile" | "run";
  path: string;
  runtimeRelease: Binding;
  qualify: typeof qualifyVerificationAcquisition;
}) {
  try {
    if (process.versions.node.split(".")[0] !== "24")
      malformed("Module verification requires Node 24.");
    requireBinding(
      "enrolled verification runtime",
      input.runtimeRelease,
      InstalledVerificationReleaseOwner.loadFixed().anchor.release,
      "stale-input",
    );
    const packet = readJson(await readVerificationInput(input.path));
    const snapshot =
      input.action === "run" && isRecord(packet) ? packet.snapshot : packet;
    if (
      !isRecord(snapshot) ||
      !isRecord(snapshot.admission) ||
      snapshot.admission.kind !== "acquisition-handle/1" ||
      snapshot.admission.owner !== "controls-publication"
    )
      throw new VerificationFailure({
        kind: "unsupported-admission",
        admission: "acquisition-handle/1",
      });
    const acquire = (request: unknown) =>
      loadQualifiedVerificationAdmission(request, input.qualify);
    const report =
      input.action === "compile"
        ? compileModuleVerification(await acquire(snapshot))
        : await executeVerificationRun(packet, acquire);
    return { report, failed: verificationFailed(report) };
  } catch (error) {
    return { report: verificationProblem(error), failed: true };
  }
}
