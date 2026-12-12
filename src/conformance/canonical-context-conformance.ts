import type { ControlRead } from "../controls/types.js";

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

  return {
    scope: "selected-terms-and-decisions",
    authority: {
      contractVersion: read.shape.head.contractVersion,
      generation: read.shape.head.generation.id,
      termsPath: terms.path,
      decisionsPath: decisions.path,
    },
  };
}
