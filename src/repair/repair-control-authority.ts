import {
  moduleHeadPath,
  recordSelectorPath,
} from "../controls/authority-paths.js";
import { repairInventoryPaths } from "./repair-inventory-paths.js";
import { RepairPlanError } from "./repair-plan-error.js";
import type {
  CompleteRepairInventory,
  RepairOperation,
  RepairParentReference,
} from "./types.js";

const authorityPaths = [recordSelectorPath, moduleHeadPath];
const foldedAuthorityPaths = new Set(authorityPaths.map(foldedPath));
const authorityNames = new Set(
  authorityPaths.map((path) =>
    foldedPath(path.slice(path.lastIndexOf("/") + 1)),
  ),
);
const authorityHome = moduleHeadPath.slice(0, moduleHeadPath.lastIndexOf("/"));
const folderMimeType = "application/vnd.google-apps.folder";

export function isRepairControlAuthorityPath(path: string): boolean {
  return foldedAuthorityPaths.has(foldedPath(path));
}

export function isRepairControlAuthorityName(name: string): boolean {
  return authorityNames.has(foldedPath(name));
}

export function repairAuthorityCarrierIds(
  inventory: CompleteRepairInventory,
  operations: RepairOperation[],
): string[] {
  const directories = new Set(
    inventory.items
      .filter(({ mimeType }) => mimeType === folderMimeType)
      .map(({ id }) => id),
  );
  return operations.flatMap((operation) =>
    operation.kind === "relocate-item" &&
    operation.destination.parent.kind === "existing" &&
    operation.destination.parent.id === inventory.rootId &&
    foldedPath(operation.destination.name) === foldedPath(authorityHome) &&
    directories.has(operation.sourceId)
      ? [operation.sourceId]
      : [],
  );
}

export function requireLegacyRepairAuthority(
  inventory: CompleteRepairInventory,
): Map<string, string> {
  const paths = repairInventoryPaths(inventory);
  const occupiedPaths = new Set(
    [
      ...paths.values(),
      ...inventory.localArtifacts.map(({ relativePath }) => relativePath),
    ]
      .filter(isRepairControlAuthorityPath)
      .map(foldedPath),
  );
  const occupied = authorityPaths.filter((path) =>
    occupiedPaths.has(foldedPath(path)),
  );
  const [first, second] = occupied;
  if (first === undefined) return paths;
  if (second !== undefined) {
    throw new RepairPlanError(
      `Competing Module control authority at ${first} and ${second}; direct repair coverage is unavailable.`,
    );
  }
  const kind = first === recordSelectorPath ? "Selected-record" : "Generated";
  throw new RepairPlanError(
    `${kind} Module control authority path is occupied at ${first}; direct repair coverage is unavailable.`,
  );
}

type Location = { name: string; parent: RepairParentReference };

export function forbidRepairAuthorityPublication(
  inventory: CompleteRepairInventory,
  operations: RepairOperation[],
): void {
  const itemIds = new Set(inventory.items.map(({ id }) => id));
  const root = `existing:${inventory.rootId}`;
  const locations = new Map<string, Location>();
  for (const item of inventory.items) {
    if (item.id === inventory.rootId) continue;
    const parentId = item.parentIds.find((id) => itemIds.has(id));
    if (parentId !== undefined)
      locations.set(`existing:${item.id}`, {
        name: item.name,
        parent: { kind: "existing", id: parentId },
      });
  }

  for (const operation of operations) {
    if (operation.kind === "retire-item") {
      locations.delete(`existing:${operation.sourceId}`);
      continue;
    }
    if (operation.kind === "retire-local-artifact") continue;
    const key =
      operation.kind === "relocate-item"
        ? `existing:${operation.sourceId}`
        : `planned:${operation.operationId}`;
    const location =
      operation.kind === "relocate-item" ? operation.destination : operation;
    locations.set(key, location);
    const parentKey = locationKey(location.parent);
    const parent = locations.get(parentKey);
    const publishesAuthority =
      authorityNames.has(foldedPath(location.name)) &&
      parent !== undefined &&
      foldedPath(parent.name) === foldedPath(authorityHome) &&
      locationKey(parent.parent) === root;
    const carriesAuthority =
      parentKey === root &&
      foldedPath(location.name) === foldedPath(authorityHome) &&
      [...locations.values()].some(
        (child) =>
          locationKey(child.parent) === key &&
          authorityNames.has(foldedPath(child.name)),
      );
    if (publishesAuthority || carriesAuthority) {
      throw new RepairPlanError(
        `Repair operation ${operation.operationId} would publish Module control authority; direct repair coverage is unavailable.`,
      );
    }
  }
}

function locationKey(reference: RepairParentReference): string {
  return reference.kind === "existing"
    ? `existing:${reference.id}`
    : `planned:${reference.operationId}`;
}

function foldedPath(path: string): string {
  return path.normalize("NFC").toLocaleLowerCase("en-US");
}
