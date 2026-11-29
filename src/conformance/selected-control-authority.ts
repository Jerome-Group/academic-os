import { recordSelectorPath } from "../controls/record-selection.js";
import type { SelectedControlEvidence } from "../mounted/read-selected-control.js";
import { moduleControlPaths } from "./control-paths.js";
import type { Finding, InventoryEntryKind } from "./types.js";

const roles = [
  [moduleControlPaths.definition, "definition"],
  [moduleControlPaths.sourceMap, "source-map"],
  [moduleControlPaths.taskRegister, "task-register"],
  [moduleControlPaths.textbookRegister, "textbook-register"],
] as const;

export function selectedAuthorityPath(
  path: string,
  selected: SelectedControlEvidence,
): string {
  const role = roles.find(([legacy]) => legacy === path)?.[1];
  return role === undefined
    ? path
    : (selected.records.find(({ kind }) => kind === role)?.path ??
        recordSelectorPath);
}

export function selectedAuthorityFindings(
  findings: Finding[],
  selected: SelectedControlEvidence | undefined,
): Finding[] {
  return findings.map((finding) => selectedAuthorityFinding(finding, selected));
}

export function selectedAuthorityText(
  text: string,
  selected: SelectedControlEvidence | undefined,
): string {
  if (selected === undefined) return text;
  for (const [legacy] of roles)
    text = text.replaceAll(legacy, selectedAuthorityPath(legacy, selected));
  return text;
}

export function selectedAuthorityFinding(
  finding: Finding,
  selected: SelectedControlEvidence | undefined,
): Finding {
  if (selected === undefined) return finding;
  const path = selectedAuthorityPath(finding.path, selected);
  const evidence = selectedAuthorityText(finding.evidence, selected);
  const explanation = selectedAuthorityText(finding.explanation, selected);
  if (
    path === finding.path &&
    evidence === finding.evidence &&
    explanation === finding.explanation
  )
    return finding;
  return {
    ...finding,
    path,
    evidence: `${evidence} Selected authority: ${recordSelectorPath}; SHA256 ${selected.selectorSha256}.`,
    explanation,
  };
}

export function selectedAuthorityStructure(
  structure: ReadonlyArray<readonly [string, InventoryEntryKind]>,
  selected: SelectedControlEvidence | undefined,
): ReadonlyArray<readonly [string, InventoryEntryKind]> {
  if (selected === undefined) return structure;
  return [
    ...structure.filter(([path]) => !roles.some(([legacy]) => legacy === path)),
    [recordSelectorPath, "file"],
    [".academic-os", "directory"],
    ...selected.records.map(
      ({ path }): readonly [string, InventoryEntryKind] => [path, "file"],
    ),
  ];
}
