import { auditCuratedNaming } from "./audit-curated-naming.js";
import { auditLatexBuilds } from "./audit-latex-builds.js";
import { auditStructuralPlacement } from "./audit-structural-placement.js";
import { auditTextbookChapters } from "./audit-textbook-chapters.js";
import { outcomeFor } from "./audit-universal-structure.js";
import type { ContextualStructure } from "./contextual-structure.js";
import type { AuditResult, Inventory } from "./types.js";

export function auditGovernedContent(
  inventory: Inventory,
  context: ContextualStructure,
): AuditResult {
  const findings = [
    ...auditStructuralPlacement(inventory, context),
    ...auditCuratedNaming(inventory),
    ...auditLatexBuilds(inventory),
    ...auditTextbookChapters(inventory),
  ];
  return { outcome: outcomeFor(findings), findings };
}
