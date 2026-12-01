import { fileURLToPath } from "node:url";
import type { Binding } from "./evaluation-bytes.js";
import type { EvaluationAcceptanceOwner } from "./evaluation.js";
import { FixedAcceptanceFiles } from "./fixed-acceptance-files.js";

const fixedRoot = fileURLToPath(
  new URL("../../../module-verification-acceptance", import.meta.url),
);

export class FixedEvaluationOwner implements EvaluationAcceptanceOwner {
  private constructor(private readonly files: FixedAcceptanceFiles) {}

  static load(): FixedEvaluationOwner | undefined {
    const files = FixedAcceptanceFiles.load({
      root: fixedRoot,
      protocol: "module-verification-evaluation-custody/1",
      anchorSubject: "fixed evaluation custody anchor",
    });
    return files && new FixedEvaluationOwner(files);
  }

  acceptedEvaluation() {
    return this.files.accepted;
  }

  read(expected: Binding) {
    return this.files.read(expected);
  }

  requireCurrent(): void {
    this.files.requireCurrent();
  }
}
