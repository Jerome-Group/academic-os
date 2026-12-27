import { readdir } from "node:fs/promises";

import type { ResolvedResearchProject } from "../config/index.js";
import {
  planResearchProjectConformance,
  type ResearchProjectControls,
  type ResearchProjectInventory,
} from "../conformance/index.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { isMeetingNotePath } from "../conformance/research-project-controls/meeting-paths.js";
import { loadResearchProjectContract } from "../contract/load-research-project-contract.js";
import { researchProjectSharedControlPaths } from "../contract/research-project-structure.js";
import type { ResearchProjectSeedPlan } from "../seed/index.js";
import { seedFileBytes } from "../seed/seed-operation-bytes.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { inventoryDirectory } from "./inventory-mounted-module.js";
import { readResearchProjectControls } from "./read-research-project-controls.js";
import type { ResolvedConfiguredResearchProjectRoots } from "./resolve-configured-research-project-roots.js";
import { optionalLstat } from "./seed-file.js";
import type { ResearchProjectSeedTargetIdentity } from "./seed-operation-journal.js";
import {
  inspectExistingSeedContents,
  projectedSeedEntries,
  seedLinkBlocker,
} from "./seed-target-state.js";

export function researchProjectSeedTargetIdentity(
  roots: ResolvedConfiguredResearchProjectRoots,
): ResearchProjectSeedTargetIdentity {
  return {
    kind: "research-project",
    projectKey: roots.project.key,
    folder: roots.project.folder,
    parentRoot: roots.researchRoot,
    projectRoot: roots.projectRoot,
  };
}

export async function inspectResearchProjectSeedTarget(
  target: ResearchProjectSeedTargetIdentity,
  plan: ResearchProjectSeedPlan,
): Promise<string[]> {
  const matchingNames = (await readdir(target.parentRoot))
    .filter((name) => name.toUpperCase() === target.folder.toUpperCase())
    .sort();
  if (matchingNames.length > 1) {
    return [
      `Multiple research targets differ only by case: ${matchingNames.join(", ")}.`,
    ];
  }
  if (matchingNames.length === 1 && matchingNames[0] !== target.folder) {
    return [
      `Expected ${target.folder}, found case variant ${matchingNames[0]}.`,
    ];
  }
  const metadata = await optionalLstat(target.projectRoot);
  if (metadata === undefined) return [];
  if (metadata.isSymbolicLink()) {
    return [`Existing research target ${target.folder} is a symbolic link.`];
  }
  if (!metadata.isDirectory()) {
    return [`Existing research target ${target.folder} is not a directory.`];
  }
  return await inspectExistingSeedContents(
    target.projectRoot,
    plan.operations,
    "research-project",
  );
}

export async function auditProjectedResearchProjectSeedTarget(input: {
  target: ResearchProjectSeedTargetIdentity;
  project: ResolvedResearchProject;
  plan: ResearchProjectSeedPlan;
}): Promise<string[]> {
  const entries = await projectedSeedEntries(
    input.target.projectRoot,
    input.plan.operations,
  );
  const controlPaths = new Set<string>([
    ...Object.values(researchProjectControlPaths),
    ...researchProjectSharedControlPaths,
  ]);
  const contentsByPath = new Map(
    input.plan.operations
      .filter(
        ({ kind, path }) =>
          kind === "file" &&
          (controlPaths.has(path) || isMeetingNotePath(path)),
      )
      .map((operation) => [
        operation.path,
        seedFileBytes(operation).toString("utf8"),
      ]),
  );
  const controls: ResearchProjectControls = {
    ...Object.fromEntries(
      Object.entries(researchProjectControlPaths).flatMap(([name, path]) => {
        const contents = contentsByPath.get(path);
        return contents === undefined ? [] : [[name, contents]];
      }),
    ),
    meetingNotes: Object.fromEntries(
      [...contentsByPath].filter(([path]) => isMeetingNotePath(path)),
    ),
    sharedControls: Object.fromEntries(
      researchProjectSharedControlPaths.flatMap((path) => {
        const contents = contentsByPath.get(path);
        return contents === undefined ? [] : [[path, contents]];
      }),
    ),
  };
  return await auditResearchInventory({
    project: input.project,
    inventory: {
      projectKey: input.project.key,
      entries,
    },
    controls,
    prefix: "Projected ",
  });
}

export async function auditResearchProjectSeedRoot(input: {
  root: string;
  project: ResolvedResearchProject;
}): Promise<string[]> {
  const entries = await inventoryDirectory(input.root);
  const blocker = seedLinkBlocker(entries, "research-project");
  if (blocker !== undefined) return [blocker];
  return await auditResearchInventory({
    project: input.project,
    inventory: {
      projectKey: input.project.key,
      entries,
    },
    controls: await readResearchProjectControls(
      input.root,
      entries.map(({ path }) => path),
    ),
    prefix: "",
  });
}

export async function auditResearchProjectSeedTarget(input: {
  target: ResearchProjectSeedTargetIdentity;
  project: ResolvedResearchProject;
}): Promise<string[]> {
  const metadata = await optionalLstat(input.target.projectRoot);
  if (metadata === undefined || !metadata.isDirectory()) {
    return [
      `Expected research-project target is absent: ${input.target.folder}.`,
    ];
  }
  await ensureMaterialized(input.target.projectRoot);
  return await auditResearchProjectSeedRoot({
    root: input.target.projectRoot,
    project: input.project,
  });
}

async function auditResearchInventory(input: {
  project: ResolvedResearchProject;
  inventory: ResearchProjectInventory;
  controls: ResearchProjectControls;
  prefix: string;
}): Promise<string[]> {
  const audit = planResearchProjectConformance({
    target: input.project,
    inventory: input.inventory,
    controls: input.controls,
    contract: await loadResearchProjectContract(),
  });
  return audit.findings
    .filter(({ status }) => status === "fail" || status === "requires-decision")
    .map(
      ({ ruleId, path, evidence }) =>
        `${input.prefix}${ruleId} ${path}: ${evidence}`,
    );
}
