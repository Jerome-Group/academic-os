import type { InventoryProvenance } from "../conformance/index.js";

export function inventoriesCanBeCompared(
  current: InventoryProvenance | undefined,
  previous: InventoryProvenance | undefined,
): boolean {
  return (
    current?.completeness === "complete" &&
    previous?.completeness === "complete" &&
    current.source === previous.source &&
    current.target === previous.target
  );
}

interface FindingSnapshot<F> {
  contractVersion: number | "unavailable";
  findings: F[];
}

export function compareObservationFindings<F extends { status: string }>(
  current: FindingSnapshot<F>,
  previous: FindingSnapshot<F> | undefined,
  key: (finding: F) => string,
  order: (left: F, right: F) => number,
) {
  if (
    previous !== undefined &&
    previous.contractVersion !== current.contractVersion
  ) {
    return {
      basis: "contract-version-changed" as const,
      contractChange: {
        from: previous.contractVersion,
        to: current.contractVersion,
      },
      new: [],
      unchanged: [],
      resolved: [],
    };
  }

  const actionable = ({ status }: F) =>
    status !== "pass" && status !== "not-applicable";
  const currentFindings = current.findings.filter(actionable).sort(order);
  if (previous === undefined) {
    return {
      basis: "no-prior-observation" as const,
      new: currentFindings,
      unchanged: [],
      resolved: [],
    };
  }

  const previousFindings = previous.findings.filter(actionable).sort(order);
  const currentKeys = new Set(currentFindings.map(key));
  const previousKeys = new Set(previousFindings.map(key));
  return {
    basis: "compatible-observation" as const,
    new: currentFindings.filter((finding) => !previousKeys.has(key(finding))),
    unchanged: currentFindings.filter((finding) =>
      previousKeys.has(key(finding)),
    ),
    resolved: previousFindings.filter(
      (finding) => !currentKeys.has(key(finding)),
    ),
  };
}
