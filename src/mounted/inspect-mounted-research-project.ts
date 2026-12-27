import type { AcademicConfig } from "../config/index.js";
import type {
  ResearchProjectControls,
  ResearchProjectInventory,
} from "../conformance/index.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { inventoryDirectory } from "./inventory-mounted-module.js";
import { readResearchProjectControls } from "./read-research-project-controls.js";
import {
  type ResolvedConfiguredResearchProjectRoots,
  resolveConfiguredResearchProjectRoots,
} from "./resolve-configured-research-project-roots.js";

export interface MountedResearchProjectAuditInput {
  target: ResolvedConfiguredResearchProjectRoots;
  inventory: ResearchProjectInventory;
  controls: ResearchProjectControls;
}

export async function inspectMountedResearchProject(
  config: AcademicConfig,
  key: string,
  readInventory?: () => Promise<ResearchProjectInventory>,
): Promise<MountedResearchProjectAuditInput> {
  const target = await resolveConfiguredResearchProjectRoots(config, key, {
    requireProject: true,
  });
  return inspectResolvedMountedResearchProject(target, readInventory);
}

export async function inspectResolvedMountedResearchProject(
  target: ResolvedConfiguredResearchProjectRoots,
  readInventory?: () => Promise<ResearchProjectInventory>,
): Promise<MountedResearchProjectAuditInput> {
  await ensureMaterialized(
    target.projectRoot,
    readInventory === undefined ? "tree" : "entry",
  );
  const inventory =
    readInventory === undefined
      ? await inventoryMountedResearchProject(target)
      : await readInventory();
  return {
    target,
    inventory,
    controls: await readResearchProjectControls(
      target.projectRoot,
      inventory.entries
        .filter(({ kind }) => kind === "file")
        .map(({ path }) => path),
      readInventory !== undefined,
    ),
  };
}

async function inventoryMountedResearchProject(
  target: ResolvedConfiguredResearchProjectRoots,
): Promise<ResearchProjectInventory> {
  return {
    projectKey: target.project.key,
    entries: await inventoryDirectory(target.projectRoot),
    provenance: {
      source: "mounted",
      target: target.projectRoot,
      completeness: "complete",
      diagnostics: [],
      excludedTrashedItems: 0,
    },
  };
}
