import type { SeedMode, SeedPlan, SeedReport } from "../seed/index.js";
import { resolveConfiguredRoots } from "./resolve-configured-roots.js";
import {
  seedPlanDigest,
  type ModuleSeedTargetIdentity,
  type SeedTargetIdentity,
} from "./seed-operation-journal.js";
import {
  seedMountedTarget,
  type MountedSeedAdapter,
} from "./seed-mounted-target.js";
import {
  auditProjectedSeedTarget,
  auditSeedRoot,
  auditSeedTarget,
  inspectSeedTarget,
  seedContractVersion,
  seedTargetIdentity,
} from "./seed-target-state.js";
import type { LocalConfig, SeedExecutionOptions } from "./types.js";

export async function seedMountedModule(
  config: LocalConfig,
  plan: SeedPlan,
  mode: SeedMode,
  options: SeedExecutionOptions & { legacyPlan?: SeedPlan } = {},
): Promise<SeedReport> {
  const roots = await resolveConfiguredRoots(config);
  const target = seedTargetIdentity(roots.semesterRoot, plan);
  function adapterForPlan(approved: SeedPlan): MountedSeedAdapter {
    return {
      parentRoot: roots.semesterRoot,
      stateRoot: roots.stateRoot,
      target,
      plan: approved,
      contractVersion: seedContractVersion(approved),
      stagingPrefix: `.academic-os-stage-${approved.module}-`,
      inspectTarget: async () => await inspectSeedTarget(target, approved),
      auditProjectedTarget: async () =>
        await auditProjectedSeedTarget(target, approved),
      auditRoot: async (root) => await auditSeedRoot(root, approved),
      auditTarget: async () => await auditSeedTarget(target, approved),
      sameTarget: sameModuleTarget,
      completedEvidence:
        "Existing module matches the approved plan; no changes proposed and repeated resume is a no-op.",
    };
  }
  const adapter = adapterForPlan(plan);
  const legacyPlan = options.legacyPlan;
  if (legacyPlan !== undefined) {
    adapter.adapterForPlanDigest = (digest) =>
      digest === seedPlanDigest(legacyPlan)
        ? adapterForPlan(legacyPlan)
        : undefined;
  }
  const result = await seedMountedTarget(adapter, mode, options);
  return {
    schemaVersion: 1,
    module: { code: plan.module, semester: plan.semester },
    ...result,
  };
}

function sameModuleTarget(
  left: SeedTargetIdentity,
  right: SeedTargetIdentity,
): boolean {
  if (!isModuleTarget(left) || !isModuleTarget(right)) return false;
  return (
    left.module === right.module &&
    left.semester === right.semester &&
    left.semesterRoot === right.semesterRoot &&
    left.moduleRoot === right.moduleRoot
  );
}

function isModuleTarget(
  target: SeedTargetIdentity,
): target is ModuleSeedTargetIdentity {
  return !("kind" in target);
}
