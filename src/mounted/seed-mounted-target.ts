import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { OperationalError } from "../operational-error.js";
import type { SeedMode, SeedOperation, SeedOutcome } from "../seed/index.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import {
  claimedSeedRootMatches,
  publishSeedPlan,
  type SeedExecutionFailure,
  seedCheckpoint,
  seedRootClaim,
  stageSeedPlan,
} from "./execute-seed-operations.js";
import { optionalLstat } from "./seed-file.js";
import {
  appendSeedJournalEvent,
  readSeedJournal,
  type SeedablePlan,
  type SeedJournal,
  type SeedTargetIdentity,
  seedJournalPath,
  seedPlanDigest,
  seedTargetLabel,
  seedTargetRoot,
  startSeedJournal,
} from "./seed-operation-journal.js";
import {
  captureSeedOwnership,
  inspectSeedOwnership,
  inspectSeedStateRoot,
  removeOwnedSeedStage,
  seedStage,
} from "./seed-ownership.js";
import {
  inspectSeedOperationState,
  type OperationState,
  publicSeedOperation,
} from "./seed-target-state.js";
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
  const stateIssue = await inspectSeedStateRoot(adapter.stateRoot);
  if (stateIssue !== undefined)
    return blockedResult(emptyProgress(adapter.plan.operations), [stateIssue]);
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
    await ensureMaterialized(adapter.parentRoot, "entry");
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
  const planningBlockers = [
    ...adapter.plan.blockers,
    ...(adapter.planningBlockers ?? []),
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
    journalPath,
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
      const ownershipBlocker = await inspectSeedOwnership(journal);
      if (ownershipBlocker !== undefined)
        return blockedResult(current, [ownershipBlocker]);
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
  const previous = journal?.events.at(-1);
  if (journal !== undefined && options.resume !== true) {
    return progressResult("safely-resumable", current, [
      ...(previous?.type === "failure"
        ? [`The interrupted failure was rechecked: ${previous.evidence}`]
        : []),
      ...(previous?.type === "outcome"
        ? [
            `The prior ${previous.outcome} outcome was rechecked: ${lastFailure(journal)}`,
          ]
        : []),
      "Target preconditions and the approved plan match; pass resume explicitly to continue additively.",
    ]);
  }
  if (journal !== undefined && previous?.type === "failure") {
    await appendSeedJournalEvent(journal, {
      type: "outcome",
      outcome: previous.recordedOutcome ?? "interrupted",
    });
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
  const stage = privateStage(adapter, journalPath);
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
        stage.root,
        targetRoot,
        adapter.plan.operations,
      ),
      stagingRoot: join(stage.root, `${stage.prefix}${randomUUID()}`),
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
      phase: "finalization",
      evidence: cleanup,
    });
  const ownershipBlocker = await inspectSeedOwnership(activeJournal);
  if (ownershipBlocker !== undefined)
    return await finalizeFailure(activeJournal, adapter, {
      outcome: "blocked",
      phase: "finalization",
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
  const evidence = [failure.evidence];
  if (failure.phase !== "finalization") {
    evidence.push(
      (await removeOwnedSeedStage(journal)) ??
        "The safely handled failure removed temporary staging; the private journal was retained.",
    );
  }
  await appendSeedJournalEvent(journal, {
    type: "failure",
    phase: failure.phase,
    evidence: failure.evidence,
    recordedOutcome: failure.outcome,
  });
  await appendSeedJournalEvent(journal, {
    type: "outcome",
    outcome: failure.outcome,
  });
  const current = await inspectSeedOperationState(
    seedTargetRoot(adapter.target),
    adapter.plan.operations,
  );
  return progressResult(failure.outcome, current, evidence);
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
  const location =
    journal.started.ownership.stageParent === undefined
      ? legacyStage(adapter)
      : privateStage(adapter, journal.path);
  if (
    journal.events.some(
      (event) =>
        (event.type === "started" || event.type === "stage-planned") &&
        (event.stagingRoot !==
          join(location.root, basename(event.stagingRoot)) ||
          !isStagingName(basename(event.stagingRoot), location.prefix)),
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

function legacyStage(adapter: MountedSeedAdapter) {
  return { root: adapter.parentRoot, prefix: adapter.stagingPrefix };
}

function privateStage(adapter: MountedSeedAdapter, journalPath: string) {
  return {
    root: adapter.stateRoot,
    prefix: `.academic-os-stage-${basename(journalPath, ".jsonl")}-`,
  };
}

async function reconcileStagingArtifacts(
  adapter: MountedSeedAdapter,
  journalPath: string,
  journal: SeedJournal | undefined,
): Promise<string | undefined> {
  const expected = journal === undefined ? undefined : seedStage(journal).root;
  for (const { root, prefix } of [
    legacyStage(adapter),
    privateStage(adapter, journalPath),
  ]) {
    const unrelated = (await readdir(root)).filter(
      (name) => isStagingName(name, prefix) && join(root, name) !== expected,
    );
    if (unrelated.length === 0) continue;
    const names = unrelated.sort().join(", ");
    return journal === undefined
      ? `Staging artifact has no matching journal: ${names}.`
      : `Staging artifacts do not belong to the resumable journal: ${names}.`;
  }
  return undefined;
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
