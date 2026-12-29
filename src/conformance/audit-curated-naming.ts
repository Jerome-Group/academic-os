import { basename } from "node:path";

import { artifactHomes } from "../contract/artifact-homes.js";
import { textbookChaptersPath } from "../contract/textbook-chapters.js";
import { moduleSupportDirectory } from "../contract/universal-structure.js";
import { controlPaths, curatedRoots } from "./contract-paths.js";
import { isCuratedFileName } from "./curated-filename.js";
import { deterministicFailure, withDeterministicPass } from "./finding.js";
import { isInsideRoot } from "./inventory-paths.js";
import type { Finding, Inventory } from "./types.js";

export function auditCuratedNaming(inventory: Inventory): Finding[] {
  const governedFiles = inventory.entries.filter(
    ({ path, kind }) =>
      kind === "file" &&
      isCuratedPath(path) &&
      !isExemptPath(path) &&
      !controlPaths.has(basename(path)),
  );
  const deterministic = governedFiles.flatMap(({ path }) =>
    isCuratedFileName(basename(path), inventory.moduleCode)
      ? []
      : [
          deterministicFailure(
            "MF-NAMING-002",
            path,
            `Curated filename ${basename(path)} does not match ${inventory.moduleCode}_Title_Case.ext with supported sequence, year, and date tokens.`,
            "Start with the owning Module and activity. Keep a printed year or use the first AY year for S1 and the second for S2. Move old codes after the year. Use a lowercase extension.",
          ),
        ],
  );
  return withDeterministicPass(
    deterministic,
    "MF-NAMING-002",
    ".",
    `All ${governedFiles.length} governed curated files use contract names.`,
    "Naming applies only to curated academic homes, excluding controls, open roots, and build outputs.",
  );
}

function isCuratedPath(path: string): boolean {
  return curatedRoots.some((root) => isInsideRoot(path, root));
}

// The chapter home is exempt because MF-TEXTBOOK-004 fixes its names exactly, down to the Book key
// an Owner-qualified collision spells in capitals this rule's Title Case would refuse.
function isExemptPath(path: string): boolean {
  return (
    isInsideRoot(path, textbookChaptersPath) ||
    isInsideRoot(path, "10 Learning Materials/30 Personal Notes/support") ||
    ([artifactHomes.project, artifactHomes.lab].some((home) =>
      path.startsWith(`${home}/30 Working/`),
    ) &&
      path.split("/").slice(0, -1).includes(moduleSupportDirectory)) ||
    path.split("/").includes("build")
  );
}
