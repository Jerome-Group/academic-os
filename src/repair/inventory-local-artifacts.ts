import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";

import { checksumFile } from "../checksum-file.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";

import {
  isRepairControlAuthorityDirectory,
  isRepairControlAuthorityName,
  isRepairControlAuthorityPath,
  requireLegacyRepairAuthorityPaths,
} from "./repair-control-authority.js";
import { repairInventoryPaths } from "./repair-inventory-paths.js";
import { RepairPlanError } from "./repair-plan-error.js";
import type { CompleteRepairInventory, LocalRepairArtifact } from "./types.js";

export async function requireMountedLegacyRepairAuthority(
  moduleRoot: string,
): Promise<void> {
  await ensureMaterialized(moduleRoot);
  const entries = await readdir(moduleRoot);
  const admin = entries.filter(isRepairControlAuthorityDirectory);
  const [name] = admin;
  if (name === undefined) return;
  const path = join(moduleRoot, name);
  const metadata = await lstat(path);
  if (admin.length !== 1 || (!metadata.isDirectory() && !metadata.isFile())) {
    throw new RepairPlanError(
      "Mounted Module Admin location is ambiguous or unsafe.",
    );
  }
  if (!metadata.isDirectory()) return;
  const children = await readdir(path);
  requireLegacyRepairAuthorityPaths(
    children.map((child) => `${name}/${child}`),
  );
}

export async function inventoryLocalRepairArtifacts(
  moduleRoot: string,
  driveInventory: CompleteRepairInventory,
  options?: {
    authorityCarrierIds: readonly string[];
    relocatingCarrierId?: string;
  },
): Promise<LocalRepairArtifact[]> {
  await ensureMaterialized(moduleRoot);
  const paths = repairInventoryPaths(driveInventory);
  const relocatingCarrierId = options?.relocatingCarrierId;
  if (
    relocatingCarrierId !== undefined &&
    driveInventory.items.some(
      (item) =>
        item.parentIds.includes(relocatingCarrierId) &&
        isRepairControlAuthorityName(item.name),
    )
  ) {
    throw new RepairPlanError(
      `Module Admin relocation would carry a Drive control authority entry from ${relocatingCarrierId}; direct repair coverage is unavailable.`,
    );
  }
  const inventory: MountedRepairInventory = {
    drivePaths: new Set(paths.values()),
    unobservedCarriers: new Set(),
    relocatingCarrierPath:
      relocatingCarrierId === undefined
        ? undefined
        : paths.get(relocatingCarrierId),
    artifacts: [],
  };
  const carrierIds = new Set(options?.authorityCarrierIds);
  if (relocatingCarrierId !== undefined) carrierIds.add(relocatingCarrierId);
  for (const id of carrierIds) {
    const path = paths.get(id);
    if (path === undefined) {
      throw new RepairPlanError(
        `Module Admin relocation source is absent from Drive inventory: ${id}.`,
      );
    }
    inventory.unobservedCarriers.add(path);
  }
  await walk(moduleRoot, "", inventory);
  const [unobserved] = inventory.unobservedCarriers;
  if (unobserved !== undefined) {
    throw new RepairPlanError(
      `Cannot verify the mounted Module Admin relocation source at ${unobserved}.`,
    );
  }
  return inventory.artifacts.sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath),
  );
}

interface MountedRepairInventory {
  drivePaths: Set<string>;
  unobservedCarriers: Set<string>;
  relocatingCarrierPath: string | undefined;
  artifacts: LocalRepairArtifact[];
}

async function walk(
  root: string,
  relativeDirectory: string,
  inventory: MountedRepairInventory,
): Promise<void> {
  const directory = join(root, relativeDirectory);
  const entries = await readdir(directory, { withFileTypes: true });
  const carriesModuleAdmin =
    inventory.unobservedCarriers.delete(relativeDirectory);
  for (const entry of entries) {
    const relativePath =
      relativeDirectory === ""
        ? entry.name
        : `${relativeDirectory}/${entry.name}`;
    if (
      !inventory.drivePaths.has(relativePath) &&
      isRepairControlAuthorityPath(relativePath)
    ) {
      throw new RepairPlanError(
        `Mounted-only Module control authority path is occupied at ${relativePath}; direct repair coverage is unavailable.`,
      );
    }
    if (
      carriesModuleAdmin &&
      isRepairControlAuthorityName(entry.name) &&
      (relativeDirectory === inventory.relocatingCarrierPath ||
        !inventory.drivePaths.has(relativePath))
    ) {
      throw new RepairPlanError(
        `Module Admin relocation would carry a mounted control authority entry at ${relativePath}; direct repair coverage is unavailable.`,
      );
    }
    const path = join(root, relativePath);
    const metadata = await lstat(path, { bigint: true });
    if (metadata.isSymbolicLink()) {
      throw new RepairPlanError(
        `Mounted repair inventory contains a symlink: ${relativePath}.`,
      );
    }
    if (metadata.isDirectory()) {
      await walk(root, relativePath, inventory);
      continue;
    }
    if (!metadata.isFile()) {
      throw new RepairPlanError(
        `Mounted repair inventory contains a special node: ${relativePath}.`,
      );
    }
    if (inventory.drivePaths.has(relativePath)) continue;
    const checksum = await checksumFile(path, metadata);
    inventory.artifacts.push({
      relativePath,
      device: String(metadata.dev),
      inode: String(metadata.ino),
      size: String(metadata.size),
      modifiedTime: metadata.mtimeNs.toString(),
      sha256: checksum.sha256,
    });
  }
}
