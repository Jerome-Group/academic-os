import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

import {
  auditModule,
  readDefinitionContractVersion,
  type ModuleAuditInput,
  type ModuleControls,
} from "../conformance/index.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { controlEvidence } from "../controls/evidence.js";
import { moduleHeadPath } from "../controls/authority-paths.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordSelectorPath,
} from "../controls/record-selection.js";
import { legacySeedRecordPaths } from "../seed/create-module-seed-plan.js";
import { loadModuleContract } from "../contract/load-module-contract.js";
import type { SeedOperation, SeedPlan } from "../seed/index.js";
import {
  seedFileByteLength,
  seedFileBytes,
} from "../seed/seed-operation-bytes.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { inventoryDirectory } from "./inventory-mounted-module.js";
import { OperationalError } from "../operational-error.js";
import { readModuleControls } from "./read-module-controls.js";
import {
  readModuleControlView,
  selectedControlNames,
} from "./read-module-control-view.js";
import {
  selectedControl,
  selectedControlEvidence,
} from "./read-selected-control.js";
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
  await ensureMaterialized(target.moduleRoot);
  const entries = await inventoryDirectory(target.moduleRoot);
  const symlinks = entries.filter(({ kind }) => kind === "symlink");
  if (symlinks.length > 0) {
    return [
      `Existing target contains symbolic links: ${symlinks.map(({ path }) => path).join(", ")}.`,
    ];
  }
  if (
    plan.operations.some(({ path }) => path === recordSelectorPath) &&
    entries.some(
      ({ path }) => path === moduleHeadPath || legacySeedRecordPaths.has(path),
    )
  )
    return [
      "An existing record authority requires Module migration rather than seeding.",
    ];

  const approvedRootPaths = new Set(
    plan.operations
      .map(({ path }) => path)
      .filter((path) => !path.includes("/")),
  );
  const unexpectedRoots = entries
    .filter(({ path }) => !path.includes("/") && !approvedRootPaths.has(path))
    .map(({ path }) => path);
  return unexpectedRoots.length === 0
    ? []
    : [
        `MF-UNIVERSAL-001 module root: Unexpected root content blocks additive seeding: ${unexpectedRoots.join(", ")}.`,
      ];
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
  const entries = await inventoryDirectory(target.moduleRoot);
  const symlinks = entries.filter(({ kind }) => kind === "symlink");
  if (symlinks.length > 0) {
    return [
      `Existing target contains symbolic links: ${symlinks.map(({ path }) => path).join(", ")}.`,
    ];
  }
  return await auditSeedRoot(target.moduleRoot, plan);
}

export async function auditProjectedSeedTarget(
  target: ModuleSeedTargetIdentity,
  plan: SeedPlan,
): Promise<string[]> {
  const targetMetadata = await optionalLstat(target.moduleRoot);
  const existingEntries =
    targetMetadata?.isDirectory() === true
      ? await inventoryDirectory(target.moduleRoot)
      : [];
  const paths = new Set(existingEntries.map(({ path }) => path));
  const projectedEntries = [...existingEntries];
  for (const operation of plan.operations) {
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
  const audit = auditModule(
    {
      moduleCode: plan.module,
      semester: plan.semester,
      inventory: { moduleCode: plan.module, entries: projectedEntries },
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
  const inventory = {
    moduleCode: plan.module,
    entries: await inventoryDirectory(root),
  };
  let observed: Pick<ModuleAuditInput, "controls" | "selectedControls">;
  if (plan.operations.some(({ path }) => path === recordSelectorPath)) {
    if (inventory.entries.some(({ path }) => legacySeedRecordPaths.has(path)))
      return ["A legacy Module record appeared during JSON seed publication."];
    const view = await readModuleControlView(root, inventory, plan.semester);
    if (view.kind !== "selected")
      return ["Seeded JSON authority could not be read back."];
    observed = {
      controls: view.controls,
      selectedControls: view.selectedControls,
    };
  } else {
    observed = { controls: await readModuleControls(root) };
  }
  const audit = auditModule(
    {
      moduleCode: plan.module,
      semester: plan.semester,
      inventory,
      ...observed,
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
): Pick<ModuleAuditInput, "controls" | "selectedControls"> {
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
  const files = plan.operations.flatMap((operation) =>
    operation.kind === "file" &&
    (operation.path === recordSelectorPath ||
      operation.path.startsWith(".academic-os/module-records/"))
      ? [
          {
            kind: "file" as const,
            path: operation.path,
            bytes: seedFileBytes(operation),
          },
        ]
      : [],
  );
  const authority = readRecordAuthority(plan.module, files);
  if (authority.kind !== "selected") return { controls };
  const selection = {
    ...authority,
    ...readSelectedModuleRecords(authority, files),
    evidence: controlEvidence(files),
  };
  Object.assign(
    controls,
    Object.fromEntries(
      Object.entries(selectedControlNames).map(([name, kind]) => [
        name,
        selectedControl(selection, kind).text,
      ]),
    ),
  );
  return { controls, selectedControls: selectedControlEvidence(selection) };
}

export async function inspectSeedOperation(
  root: string,
  operation: SeedOperation,
): Promise<"absent" | "matching" | "conflict"> {
  const path = containedSeedPath(root, operation.path);
  const metadata = await optionalLstat(path);
  if (metadata === undefined) return "absent";
  if (metadata.isSymbolicLink()) return "conflict";
  if (operation.kind === "directory") {
    return metadata.isDirectory() ? "matching" : "conflict";
  }
  if (!metadata.isFile()) return "conflict";
  return (await readFile(path)).equals(seedFileBytes(operation))
    ? "matching"
    : "conflict";
}

export async function createSeedOperation(
  root: string,
  operation: SeedOperation,
): Promise<void> {
  const path = containedSeedPath(root, operation.path);
  if (operation.kind === "directory") {
    await mkdir(path);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, seedFileBytes(operation), { flag: "wx" });
}

export async function optionalLstat(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function containedSeedPath(root: string, operationPath: string): string {
  const candidate = resolve(root, operationPath);
  const pathFromRoot = relative(root, candidate);
  if (
    pathFromRoot === "" ||
    pathFromRoot === ".." ||
    pathFromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) ||
    isAbsolute(pathFromRoot)
  ) {
    throw new OperationalError(
      "out-of-root",
      `Seed operation escapes its target root: ${operationPath}.`,
    );
  }
  return candidate;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error;
}
