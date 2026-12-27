import { readdir } from "node:fs/promises";
import { inspectSeedOperation, optionalLstat } from "./seed-file.js";
import { join } from "node:path";

import {
  auditModule,
  readDefinitionContractVersion,
  type InventoryEntry,
  type ModuleAuditInput,
  type ModuleControls,
} from "../conformance/index.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { loadModuleContract } from "../contract/load-module-contract.js";
import type { SeedOperation, SeedPlan } from "../seed/index.js";
import { seedFileByteLength } from "../seed/seed-operation-bytes.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { inventoryDirectory } from "./inventory-mounted-module.js";
import { readModuleControls } from "./read-module-controls.js";
import type { ModuleSeedTargetIdentity } from "./seed-operation-journal.js";

export interface OperationState {
  matching: SeedOperation[];
  remaining: SeedOperation[];
  conflicts: string[];
}

export function seedTargetIdentity(
  semesterRoot: string,
  plan: SeedPlan,
): ModuleSeedTargetIdentity {
  return {
    module: plan.module,
    semester: plan.semester,
    semesterRoot,
    moduleRoot: join(semesterRoot, plan.module),
  };
}

export function seedContractVersion(plan: SeedPlan): number | "unavailable" {
  return readDefinitionContractVersion(
    projectedSeedControls(plan).controls.definition,
  );
}

export function publicSeedOperation(operation: SeedOperation) {
  return { kind: operation.kind, path: operation.path };
}

export async function inspectSeedOperationState(
  root: string,
  operations: SeedOperation[],
): Promise<OperationState> {
  const matching: SeedOperation[] = [];
  const remaining: SeedOperation[] = [];
  const conflicts: string[] = [];
  for (const operation of operations) {
    const state = await inspectSeedOperation(root, operation);
    if (state === "matching") matching.push(operation);
    if (state === "absent") remaining.push(operation);
    if (state === "conflict") {
      conflicts.push(`Existing content conflicts with ${operation.path}.`);
    }
  }
  return { matching, remaining, conflicts };
}

export async function inspectSeedTarget(
  target: ModuleSeedTargetIdentity,
  plan: SeedPlan,
): Promise<string[]> {
  const matchingNames = (await readdir(target.semesterRoot))
    .filter((name) => name.toUpperCase() === target.module)
    .sort();
  if (matchingNames.length > 1) {
    return [
      `Multiple targets differ only by case: ${matchingNames.join(", ")}.`,
    ];
  }
  if (matchingNames.length === 1 && matchingNames[0] !== target.module) {
    return [
      `Expected ${target.module}, found case variant ${matchingNames[0]}.`,
    ];
  }
  const metadata = await optionalLstat(target.moduleRoot);
  if (metadata === undefined) return [];
  if (metadata.isSymbolicLink()) {
    return [`Existing target ${target.module} is a symbolic link.`];
  }
  if (!metadata.isDirectory()) {
    return [`Existing target ${target.module} is not a directory.`];
  }
  return await inspectExistingSeedContents(
    target.moduleRoot,
    plan.operations,
    "module",
  );
}

export async function auditSeedTarget(
  target: ModuleSeedTargetIdentity,
  plan: SeedPlan,
): Promise<string[]> {
  const metadata = await optionalLstat(target.moduleRoot);
  if (metadata === undefined || !metadata.isDirectory()) {
    return [`Expected module target is absent: ${target.module}.`];
  }
  await ensureMaterialized(target.moduleRoot);
  return await auditSeedRoot(target.moduleRoot, plan);
}

export async function auditProjectedSeedTarget(
  target: ModuleSeedTargetIdentity,
  plan: SeedPlan,
): Promise<string[]> {
  const entries = await projectedSeedEntries(
    target.moduleRoot,
    plan.operations,
  );
  const audit = auditModule(
    {
      moduleCode: plan.module,
      semester: plan.semester,
      inventory: { moduleCode: plan.module, entries },
      ...projectedSeedControls(plan),
    },
    await loadModuleContract(),
  );
  return audit.outcome === "conformant"
    ? []
    : audit.findings
        .filter(({ status }) => status !== "pass")
        .map(
          ({ ruleId, path, evidence }) =>
            `Projected ${ruleId} ${path}: ${evidence}`,
        );
}

export async function auditSeedRoot(
  root: string,
  plan: SeedPlan,
): Promise<string[]> {
  const entries = await inventoryDirectory(root);
  const blocker = seedLinkBlocker(entries, "module");
  if (blocker !== undefined) return [blocker];
  const audit = auditModule(
    {
      moduleCode: plan.module,
      semester: plan.semester,
      inventory: { moduleCode: plan.module, entries },
      controls: await readModuleControls(root),
    },
    await loadModuleContract(),
  );
  return audit.outcome === "conformant"
    ? []
    : audit.findings
        .filter(({ status }) => status !== "pass")
        .map(({ ruleId, path, evidence }) => `${ruleId} ${path}: ${evidence}`);
}

function projectedSeedControls(
  plan: SeedPlan,
): Pick<ModuleAuditInput, "controls"> {
  const contentsByPath = new Map(
    plan.operations.flatMap(({ path, contents }) =>
      contents === undefined ? [] : [[path, contents] as const],
    ),
  );
  const controls = Object.fromEntries(
    Object.entries(moduleControlPaths).flatMap(([name, path]) => {
      const contents = contentsByPath.get(path);
      return contents === undefined ? [] : [[name, contents]];
    }),
  ) as ModuleControls;
  return { controls };
}

export function seedLinkBlocker(
  entries: InventoryEntry[],
  kind: "module" | "research-project",
): string | undefined {
  const links = entries.filter(({ kind }) => kind === "symlink");
  if (links.length === 0) return undefined;
  const label = kind === "module" ? "target" : "research target";
  return `Existing ${label} contains symbolic links: ${links.map(({ path }) => path).join(", ")}.`;
}

export async function inspectExistingSeedContents(
  root: string,
  operations: SeedOperation[],
  kind: "module" | "research-project",
): Promise<string[]> {
  await ensureMaterialized(root);
  const entries = await inventoryDirectory(root);
  const blocker = seedLinkBlocker(entries, kind);
  if (blocker !== undefined) return [blocker];
  const approved = new Set(operations.map(({ path }) => path));
  const unexpected = entries
    .filter(({ path }) => !path.includes("/") && !approved.has(path))
    .map(({ path }) => path);
  if (unexpected.length === 0) return [];
  const rule =
    kind === "module"
      ? "MF-UNIVERSAL-001 module root"
      : "RP-ROOT-002 research-project root";
  return [
    `${rule}: Unexpected root content blocks additive seeding: ${unexpected.join(", ")}.`,
  ];
}

export async function projectedSeedEntries(
  root: string,
  operations: SeedOperation[],
): Promise<InventoryEntry[]> {
  const targetMetadata = await optionalLstat(root);
  const projectedEntries =
    targetMetadata?.isDirectory() === true
      ? await inventoryDirectory(root)
      : [];
  const paths = new Set(projectedEntries.map(({ path }) => path));
  for (const operation of operations) {
    if (paths.has(operation.path)) continue;
    projectedEntries.push({
      path: operation.path,
      kind: operation.kind,
      modifiedAt: "1970-01-01T00:00:00.000Z",
      ...(operation.kind === "file"
        ? { size: seedFileByteLength(operation) }
        : {}),
    });
  }
  projectedEntries.sort((left, right) => left.path.localeCompare(right.path));
  return projectedEntries;
}
