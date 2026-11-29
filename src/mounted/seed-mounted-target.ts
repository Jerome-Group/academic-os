import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import type { SeedMode, SeedOperation, SeedOutcome } from "../seed/index.js";
import {
  publishSeedPlan,
  claimedSeedRootMatches,
  seedRootClaim,
  seedCheckpoint,
  type SeedExecutionFailure,
  stageSeedPlan,
} from "./execute-seed-operations.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { OperationalError } from "../operational-error.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import {
  appendSeedJournalEvent,
  readSeedJournal,
  seedJournalPath,
  seedPlanDigest,
  seedTargetLabel,
  seedTargetParentRoot,
  seedTargetRoot,
  startSeedJournal,
  type SeedablePlan,
  type SeedJournal,
  type SeedTargetIdentity,
} from "./seed-operation-journal.js";
import {
  inspectSeedOperationState,
  optionalLstat,
  publicSeedOperation,
  type OperationState,
} from "./seed-target-state.js";
import {
  captureSeedOwnership,
  inspectSeedOwnership,
  removeOwnedSeedStage,
  seedStage,
} from "./seed-ownership.js";
import type { SeedExecutionOptions } from "./types.js";

export interface MountedSeedResult {
  outcome: SeedOutcome;
  operations: Array<Pick<SeedOperation, "kind" | "path">>;
  evidence: string[];
}

export interface MountedSeedAdapter {
  parentRoot: string;
  stateRoot: string;
  target: SeedTargetIdentity;
  plan: SeedablePlan;
  contractVersion: number | "unavailable";
  stagingPrefix: string;
  planningBlockers?: string[];
  adapterForPlanDigest?(digest: string): MountedSeedAdapter | undefined;
  inspectTarget(): Promise<string[]>;
  auditProjectedTarget(): Promise<string[]>;
  auditRoot(root: string): Promise<string[]>;
  auditTarget(): Promise<string[]>;
  sameTarget(left: SeedTargetIdentity, right: SeedTargetIdentity): boolean;
  completedEvidence: string;
}

export async function seedMountedTarget(
  adapter: MountedSeedAdapter,
  mode: SeedMode,
  options: SeedExecutionOptions = {},
): Promise<MountedSeedResult> {
  const journalPath = seedJournalPath(adapter.stateRoot, adapter.target);
  if (mode === "preview")
    return await inspectAndSeedTarget(adapter, mode, options, journalPath);
  const result = await withJournalMutationOwner(
    { stateRoot: adapter.stateRoot, journalPath },
    async (canonicalJournalPath) =>
      await inspectAndSeedTarget(adapter, mode, options, canonicalJournalPath),
  );
  return result.kind === "owned"
    ? result.value
    : blockedResult(emptyProgress(adapter.plan.operations), [result.evidence]);
}

async function inspectAndSeedTarget(
  adapter: MountedSeedAdapter,
  mode: SeedMode,
  options: SeedExecutionOptions,
  journalPath: string,
): Promise<MountedSeedResult> {
  try {
    await ensureMaterialized(adapter.parentRoot);
  } catch (error) {
    if (
      error instanceof OperationalError &&
      error.code === "unresolved-placeholder"
    ) {
      return blockedResult(emptyProgress(adapter.plan.operations), [
        error.message,
      ]);
    }
    throw error;
  }
  const journalRead = await readSeedJournal(journalPath);
  if (
    journalRead.journal !== undefined &&
    journalRead.journal.started.planDigest !== seedPlanDigest(adapter.plan)
  ) {
    adapter =
      adapter.adapterForPlanDigest?.(journalRead.journal.started.planDigest) ??
      adapter;
  }
  const planningBlockers = [
    ...adapter.plan.blockers,
    ...(adapter.planningBlockers ?? []),
    ...unresolvedPlaceholders(adapter.plan.operations),
  ];
  if (planningBlockers.length > 0) {
    return blockedResult(
      emptyProgress(adapter.plan.operations),
      planningBlockers,
    );
  }

  const targetBlockers = await adapter.inspectTarget();
  if (targetBlockers.length > 0) {
    return blockedResult(
      emptyProgress(adapter.plan.operations),
      targetBlockers,
    );
  }
  const targetRoot = seedTargetRoot(adapter.target);
  const current = await inspectSeedOperationState(
    targetRoot,
    adapter.plan.operations,
  );

  if (journalRead.diagnostic !== undefined) {
    return blockedResult(current, [journalRead.diagnostic]);
  }
  const stageBlocker = await reconcileStagingArtifacts(
    adapter,
    journalRead.journal,
  );
  if (stageBlocker !== undefined) {
    return {
      outcome: "abandoned-staging",
      operations: current.remaining.map(publicSeedOperation),
      evidence: [stageBlocker, progressEvidence(current)],
    };
  }

  const journal = journalRead.journal;
  if (journal !== undefined) {
    const journalBlockers = validateJournal(journal, adapter);
    if (journalBlockers.length > 0) {
      return blockedResult(current, journalBlockers);
    }
    const finalEvent = journal.events.at(-1);
    if (finalEvent?.type === "outcome" && finalEvent.outcome === "completed") {
      if (
        seedRootClaim(journal) !== undefined &&
        !(await claimedSeedRootMatches(journal, targetRoot))
      )
        return blockedResult(current, [
          "Completed publication root claim no longer verifies.",
        ]);
      if (journal.started.schemaVersion === 2) {
        const ownershipBlocker = await inspectSeedOwnership(journal);
        if (ownershipBlocker !== undefined)
          return blockedResult(current, [ownershipBlocker]);
      }
      return await reportCompletedTarget(adapter);
    }
  }
  if (
    journal !== undefined &&
    journal.started.preconditions.targetState === "absent" &&
    (seedRootClaim(journal) !== undefined ||
      (await optionalLstat(targetRoot)) !== undefined) &&
    !(await claimedSeedRootMatches(journal, targetRoot))
  ) {
    return blockedResult(current, [
      "Publication target has no matching durable root claim; resume refused.",
    ]);
  }
  if (journal !== undefined) {
    const ownershipBlocker = await inspectSeedOwnership(journal);
    if (ownershipBlocker !== undefined)
      return blockedResult(current, [ownershipBlocker]);
  }
  if (current.conflicts.length > 0) {
    return blockedResult(current, current.conflicts);
  }
  const projectedBlockers = await adapter.auditProjectedTarget();
  if (projectedBlockers.length > 0) {
    return blockedResult(current, projectedBlockers);
  }

  if (mode === "preview") {
    return {
      outcome: "preview",
      operations: current.remaining.map(publicSeedOperation),
      evidence: ["Preview only; no filesystem changes were made."],
    };
  }
  if (journal !== undefined && options.resume !== true) {
    const priorOutcome = journal.events.at(-1);
    return progressResult("safely-resumable", current, [
      ...(priorOutcome?.type === "outcome"
        ? [
            `The prior ${priorOutcome.outcome} outcome was rechecked: ${lastFailure(journal)}`,
          ]
        : []),
      "Target preconditions and the approved plan match; pass resume explicitly to continue additively.",
    ]);
  }
  if (
    journal !== undefined &&
    journal.started.preconditions.targetState === "absent" &&
    current.remaining.length === 0
  ) {
    const recovered = await reportCompletedTarget(adapter);
    if (recovered.outcome !== "completed") return recovered;
    const cleanup = await removeOwnedSeedStage(journal);
    if (cleanup !== undefined) return blockedResult(current, [cleanup]);
    const ownershipBlocker = await inspectSeedOwnership(journal);
    if (ownershipBlocker !== undefined)
      return blockedResult(current, [ownershipBlocker]);
    await appendSeedJournalEvent(journal, {
      type: "outcome",
      outcome: "completed",
    });
    return recovered;
  }
  if (journal === undefined && current.remaining.length === 0) {
    return await reportCompletedTarget(adapter);
  }

  const targetMetadata = await optionalLstat(targetRoot);
  const activeJournal =
    journal ??
    (await startSeedJournal({
      path: journalPath,
      target: adapter.target,
      plan: adapter.plan,
      preconditions: {
        contractVersion: adapter.contractVersion,
        targetState: targetMetadata === undefined ? "absent" : "partial",
        completedOperations: current.matching.map(({ path }) => path),
        remainingOperations: current.remaining.map(({ path }) => path),
      },
      ownership: await captureSeedOwnership(
        adapter.parentRoot,
        targetRoot,
        adapter.plan.operations,
      ),
      stagingRoot: join(
        adapter.parentRoot,
        `${adapter.stagingPrefix}${randomUUID()}`,
      ),
    }));

  await seedCheckpoint(options, "before-staging");
  const stagingFailure = await stageSeedPlan(
    activeJournal,
    adapter.plan.operations,
    adapter.auditRoot,
    options,
  );
  if (stagingFailure !== undefined) {
    return await finalizeFailure(activeJournal, adapter, stagingFailure);
  }
  await seedCheckpoint(options, "before-publication");
  const publicationFailure = await publishSeedPlan(
    activeJournal,
    targetRoot,
    seedTargetLabel(adapter.target),
    adapter.plan.operations,
    options,
  );
  if (publicationFailure !== undefined) {
    return await finalizeFailure(activeJournal, adapter, publicationFailure);
  }
  await seedCheckpoint(options, "after-publication");

  if (
    activeJournal.started.preconditions.targetState === "absent" &&
    !(await claimedSeedRootMatches(activeJournal, targetRoot))
  ) {
    return await finalizeFailure(activeJournal, adapter, {
      outcome: "blocked",
      phase: "verification",
      evidence:
        "Publication target root claim changed before final verification.",
    });
  }
  const finalVerification = await reportCompletedTarget(adapter);
  if (finalVerification.outcome !== "completed") {
    return await finalizeFailure(activeJournal, adapter, {
      outcome: "blocked",
      phase: "verification",
      evidence: finalVerification.evidence.join(" "),
    });
  }
  const cleanup = await removeOwnedSeedStage(activeJournal);
  if (cleanup !== undefined)
    return await finalizeFailure(activeJournal, adapter, {
      outcome: "blocked",
      phase: "verification",
      evidence: cleanup,
    });
  const ownershipBlocker = await inspectSeedOwnership(activeJournal);
  if (ownershipBlocker !== undefined)
    return await finalizeFailure(activeJournal, adapter, {
      outcome: "blocked",
      phase: "verification",
      evidence: ownershipBlocker,
    });
  await appendSeedJournalEvent(activeJournal, {
    type: "outcome",
    outcome: "completed",
  });
  return {
    outcome: "completed",
    operations: [],
    evidence: [
      "Approved additive seed is complete; staging artifacts were removed.",
    ],
  };
}

async function finalizeFailure(
  journal: SeedJournal,
  adapter: MountedSeedAdapter,
  failure: SeedExecutionFailure,
): Promise<MountedSeedResult> {
  const cleanup = await removeOwnedSeedStage(journal);
  await appendSeedJournalEvent(journal, {
    type: "failure",
    phase: failure.phase,
    evidence: failure.evidence,
  });
  await appendSeedJournalEvent(journal, {
    type: "outcome",
    outcome: failure.outcome,
  });
  const current = await inspectSeedOperationState(
    seedTargetRoot(adapter.target),
    adapter.plan.operations,
  );
  return progressResult(failure.outcome, current, [
    failure.evidence,
    cleanup ??
      "The safely handled failure removed temporary staging; the private journal was retained.",
  ]);
}

function validateJournal(
  journal: SeedJournal,
  adapter: MountedSeedAdapter,
): string[] {
  if (
    journal.events.some(
      (event) => !adapter.sameTarget(event.target, adapter.target),
    )
  ) {
    return ["Seed journal contains a mismatched target identity."];
  }
  if (
    !isExpectedStagingRoot(journal.started, adapter.stagingPrefix) ||
    !isExpectedStagingRoot(
      { ...journal.started, stagingRoot: seedStage(journal).root },
      adapter.stagingPrefix,
    )
  ) {
    return ["Seed journal contains an unsafe or ambiguous staging identity."];
  }
  if (
    journal.started.preconditions.contractVersion !== adapter.contractVersion
  ) {
    return ["The contract version changed after the interrupted seed."];
  }
  if (journal.started.planDigest !== seedPlanDigest(adapter.plan)) {
    return ["The approved plan changed after the interrupted seed."];
  }
  return [];
}

async function reportCompletedTarget(
  adapter: MountedSeedAdapter,
): Promise<MountedSeedResult> {
  const current = await inspectSeedOperationState(
    seedTargetRoot(adapter.target),
    adapter.plan.operations,
  );
  if (current.conflicts.length > 0 || current.remaining.length > 0) {
    return blockedResult(current, [
      ...current.conflicts,
      ...(current.remaining.length === 0
        ? []
        : ["Completed seed journal disagrees with the current target."]),
    ]);
  }
  const findings = await adapter.auditTarget();
  return findings.length === 0
    ? {
        outcome: "completed",
        operations: [],
        evidence: [adapter.completedEvidence],
      }
    : blockedResult(current, findings);
}

async function reconcileStagingArtifacts(
  adapter: MountedSeedAdapter,
  journal: SeedJournal | undefined,
): Promise<string | undefined> {
  const stages = (await readdir(adapter.parentRoot)).filter((name) =>
    isStagingName(name, adapter.stagingPrefix),
  );
  if (journal === undefined) {
    return stages.length === 0
      ? undefined
      : `Staging artifact has no matching journal: ${stages.sort().join(", ")}.`;
  }
  const expectedStage = basename(seedStage(journal).root);
  const unrelated = stages.filter((name) => name !== expectedStage);
  return unrelated.length === 0
    ? undefined
    : `Staging artifacts do not belong to the resumable journal: ${unrelated.sort().join(", ")}.`;
}

function isExpectedStagingRoot(
  started: SeedJournal["started"],
  stagingPrefix: string,
): boolean {
  const expectedParent = resolve(seedTargetParentRoot(started.target));
  const actual = resolve(started.stagingRoot);
  const name = basename(actual);
  return (
    dirname(actual) === expectedParent && isStagingName(name, stagingPrefix)
  );
}

function isStagingName(name: string, stagingPrefix: string): boolean {
  return (
    name.startsWith(stagingPrefix) && isUuid(name.slice(stagingPrefix.length))
  );
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(
    value,
  );
}

function blockedResult(
  current: OperationState,
  evidence: string[],
): MountedSeedResult {
  return progressResult("blocked", current, evidence);
}

function progressResult(
  outcome: "blocked" | "safely-resumable" | "partially-completed",
  current: OperationState,
  evidence: string[],
): MountedSeedResult {
  return {
    outcome,
    operations: current.remaining.map(publicSeedOperation),
    evidence: [...evidence, progressEvidence(current)],
  };
}

function emptyProgress(operations: SeedOperation[]): OperationState {
  return { matching: [], remaining: operations, conflicts: [] };
}

function progressEvidence(current: OperationState): string {
  return `${current.matching.length} operations completed; ${current.remaining.length} operations remaining.`;
}

function lastFailure(journal: SeedJournal): string {
  return (
    journal.events.findLast((event) => event.type === "failure")?.evidence ??
    "The prior seed outcome has no unambiguous failure evidence."
  );
}

function unresolvedPlaceholders(operations: SeedOperation[]): string[] {
  return operations.flatMap(({ path, contents }) =>
    contents !== undefined &&
    /\{\{[^}\\]+\}\}|<[^>\n]*(?:TODO|PLACEHOLDER|official URL)[^>\n]*>/iu.test(
      contents,
    )
      ? [`Unresolved placeholder in ${path}.`]
      : [],
  );
}
