import type { InventoryDiagnostic } from "../conformance/index.js";
import {
  type ListedDriveItem,
  shortcutMimeType,
} from "./drive-inventory-state.js";

export function inventoryDiagnostics(
  items: ListedDriveItem[],
  listingDiagnostics: InventoryDiagnostic[],
): InventoryDiagnostic[] {
  const visibleItems = items.filter(({ file }) => file.trashed !== true);
  return [
    ...listingDiagnostics,
    ...duplicatePathDiagnostics(visibleItems),
    ...shortcutDiagnostics(visibleItems),
  ].sort(compareDiagnostics);
}

function duplicatePathDiagnostics(
  items: ListedDriveItem[],
): InventoryDiagnostic[] {
  const counts = new Map<string, number>();
  for (const { path } of items) counts.set(path, (counts.get(path) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count > 1)
    .map(([path, count]) => ({
      kind: "duplicate-visible-name" as const,
      severity: "error" as const,
      evidence: `Drive inventory has ${count} items at visible path ${path}.`,
    }));
}

function shortcutDiagnostics(items: ListedDriveItem[]): InventoryDiagnostic[] {
  const targetByShortcut = new Map<string, string>();
  const conflicts = new Set<string>();
  const pathByShortcut = new Map<string, string>();
  const diagnostics: InventoryDiagnostic[] = [];
  for (const item of items) {
    const { file } = item;
    if (file.id === undefined || file.mimeType !== shortcutMimeType) continue;
    const knownPath = pathByShortcut.get(file.id);
    if (knownPath === undefined || item.path < knownPath) {
      pathByShortcut.set(file.id, item.path);
    }
    const targetId = file.shortcutDetails?.targetId;
    if (targetId === undefined) continue;
    const knownTarget = targetByShortcut.get(file.id);
    if (knownTarget !== undefined && knownTarget !== targetId)
      conflicts.add(file.id);
    targetByShortcut.set(file.id, targetId);
    if (item.ancestorIds.includes(targetId)) {
      diagnostics.push(shortcutCycleDiagnostic(item.path));
    }
  }

  for (const id of conflicts) {
    targetByShortcut.delete(id);
    diagnostics.push({
      kind: "unavailable-metadata",
      severity: "error",
      evidence: `Drive returned conflicting targets for shortcut ${pathByShortcut.get(id)}.`,
    });
  }

  const completed = new Set<string>();
  for (const shortcutId of targetByShortcut.keys()) {
    if (completed.has(shortcutId)) continue;
    const chain = new Set<string>();
    let current: string | undefined = shortcutId;
    while (
      current !== undefined &&
      !completed.has(current) &&
      !chain.has(current)
    ) {
      chain.add(current);
      current = targetByShortcut.get(current);
    }
    if (current !== undefined && chain.has(current)) {
      let path = pathByShortcut.get(current);
      for (
        let member = targetByShortcut.get(current);
        member !== undefined && member !== current;
        member = targetByShortcut.get(member)
      ) {
        const memberPath = pathByShortcut.get(member);
        if (
          memberPath !== undefined &&
          (path === undefined || memberPath < path)
        ) {
          path = memberPath;
        }
      }
      if (path !== undefined) diagnostics.push(shortcutCycleDiagnostic(path));
    }
    for (const id of chain) completed.add(id);
  }
  return diagnostics;
}

function shortcutCycleDiagnostic(path: string): InventoryDiagnostic {
  return {
    kind: "shortcut-cycle",
    severity: "error",
    evidence: `Drive shortcut relationships form a cycle reachable from ${path}.`,
  };
}

function compareDiagnostics(
  left: InventoryDiagnostic,
  right: InventoryDiagnostic,
): number {
  return `${left.kind}\u0000${left.evidence}`.localeCompare(
    `${right.kind}\u0000${right.evidence}`,
  );
}
