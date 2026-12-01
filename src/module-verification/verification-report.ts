import type {
  CompileResult,
  RunResult,
} from "../controls/generated/module-verification-1.js";

export function verificationFailed(report: CompileResult | RunResult): boolean {
  if (report.kind === "recorded")
    return report.proof.results.some(
      ({ kind }) => kind === "failed" || kind === "unmet",
    );
  return (
    report.kind === "refused" ||
    report.kind === "unmet" ||
    report.kind === "review-required" ||
    report.kind === "run-interrupted" ||
    report.kind === "retained-locally"
  );
}
