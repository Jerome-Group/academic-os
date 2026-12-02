import type { ControlRead } from "../controls/types.js";
import { controlFinding } from "./control-finding.js";
import { moduleControlPaths } from "./control-paths.js";
import type { ContractRuleId } from "./types.js";

export function canonicalContextConformance(
  read: Extract<ControlRead, { kind: "canonical" }>,
) {
  if (
    read.coverage !== "validated-module-data" ||
    read.shape.head.contractVersion !== 9
  )
    return undefined;

  const terms = read.controls.find(({ role }) => role === "terms");
  const decisions = read.controls.find(({ role }) => role === "decisions");
  if (!terms || !decisions) return undefined;

  const evidence =
    "The validated Contract 9 generation selects Terms and Decisions.";
  function contextFinding(
    ruleId: Extract<ContractRuleId, "MF-UNIVERSAL-001" | "MF-CONTEXT-001">,
    explanation: string,
  ) {
    return {
      ...controlFinding(
        ruleId,
        moduleControlPaths.context,
        "not-applicable",
        evidence,
        explanation,
      ),
      applicability: "Every other supported control form requires CONTEXT.md.",
    };
  }

  return {
    scope: "context-path",
    authority: {
      contractVersion: read.shape.head.contractVersion,
      generation: read.shape.head.generation.id,
      termsPath: terms.path,
      decisionsPath: decisions.path,
    },
    findings: [
      contextFinding(
        "MF-UNIVERSAL-001",
        "The legacy Context path is optional.",
      ),
      contextFinding(
        "MF-CONTEXT-001",
        "The selected Terms and Decisions supply domain context.",
      ),
    ],
  };
}
