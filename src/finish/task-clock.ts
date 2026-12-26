import { sha256 } from "../checksum.js";
import {
  clockRequirement,
  matchesClockCandidate,
  type NativeInterval,
  nativeDay,
  sameNativeInterval,
} from "./clock-interval.js";
import type { ClockSlot, ClockStore } from "./clock-storage.js";
import { FinishProblem } from "./finish-problem.js";
import type { configuredFinishTasks } from "./finish-tasks.js";
import type { Receipt } from "./journal.js";
import type { ClockRequest } from "./request.js";

type TaskPort = ReturnType<typeof configuredFinishTasks>;

export function plansClock(receipt: Receipt) {
  const { intent } = receipt;
  const effect = intent.task?.name;
  return intent.action === "plan" || effect === "create" || effect === "change";
}

function required(receipt: Receipt) {
  const { intent, plan } = receipt;
  const proposedPlacement = plansClock(receipt);
  const preserveDuration =
    intent.task?.name === "change" && intent.plan === undefined;
  const rule = clockRequirement(
    {
      activityId: intent.activityId,
      plan,
      actual: intent.actual ?? { kind: "unknown" },
    },
    proposedPlacement,
    plan,
    intent.task && "doDate" in intent.task ? intent.task.doDate : undefined,
    preserveDuration,
  );
  if (receipt.clockOverlaps?.[proposedPlacement ? "planned" : "actual"])
    return { ...rule, slots: [], limitation: "ambiguous-intervals" as const };
  if (receipt.clockIdentities?.conflict)
    return {
      ...rule,
      slots: [],
      limitation: "ambiguous-continuation" as const,
    };
  return rule;
}

const continuationPrefix = "finish-clock:";

export function isClockContinuationOccurrence(occurrenceId?: string) {
  return occurrenceId?.startsWith(continuationPrefix) === true;
}

function continuationOccurrence(
  receipt: Receipt,
  slot: number,
  revision?: string,
) {
  const { target, sessionId, activityId } = receipt.intent;
  return `${continuationPrefix}${sha256(
    JSON.stringify([
      "module" in target
        ? [target.semester, target.module]
        : [target.researchProject],
      sessionId,
      activityId,
      slot,
      ...(revision ? [revision] : []),
    ]),
  )}`;
}

type Spell = { interval: NativeInterval; occurrenceId?: string };
export type ClockIdentities = { spells: Spell[]; conflict?: true };

export function actualClockIdentities(
  receipt: Receipt,
  prior: ClockIdentities | undefined,
  occupied: boolean,
): ClockIdentities | undefined {
  if (plansClock(receipt)) return prior;
  const slots = required(receipt).slots.flatMap((slot) =>
    "interval" in slot ? [slot.interval] : [],
  );
  if (slots.length === 0) return prior;
  const previous = prior?.spells ?? [];
  const corrections = receipt.intent.clockCorrections ?? [];
  if (
    corrections.length === 0 &&
    previous.length === 1 &&
    previous[0]?.occurrenceId === undefined &&
    slots.length === 1 &&
    !occupied
  )
    return { spells: slots.map((interval) => ({ interval })) };

  const retained = new Set<Spell>();
  const corrected = new Set<(typeof corrections)[number]>();
  const spells = slots.map((interval, slot) => {
    const exact = previous.find((old) =>
      sameNativeInterval(old.interval, interval),
    );
    if (exact) {
      retained.add(exact);
      return exact;
    }
    const correction = corrections.find(({ after }) =>
      sameNativeInterval(after, interval),
    );
    const matched =
      correction &&
      previous.find(
        ({ interval: before }) =>
          sameNativeInterval(before, correction.before) &&
          before.timezone === interval.timezone &&
          Date.parse(before.start) < Date.parse(interval.end) &&
          Date.parse(interval.start) < Date.parse(before.end) &&
          !slots.some((candidate) => sameNativeInterval(candidate, before)),
      );
    if (matched && !retained.has(matched)) {
      retained.add(matched);
      corrected.add(correction);
      return { ...matched, interval };
    }
    return {
      interval,
      ...((previous.length > 0 || slot > 0 || occupied) && {
        occurrenceId: continuationOccurrence(
          receipt,
          slot,
          previous.length > 0 ? receipt.digest : undefined,
        ),
      }),
    };
  });
  // A missing old spell may still own a Task or an unknown create. Never
  // reassign it to a changed spell, including a merge or a boundary change.
  return retained.size !== previous.length ||
    corrected.size !== corrections.length
    ? { spells: previous, conflict: true }
    : { spells };
}

function slotOccurrence(receipt: Receipt, slot: number) {
  const spell = receipt.clockIdentities?.spells[slot];
  if (spell)
    return (
      spell.occurrenceId ??
      (receipt.clockRoute?.occupied
        ? continuationOccurrence(receipt, slot)
        : undefined)
    );
  return slot !== 0 || receipt.clockRoute?.occupied
    ? continuationOccurrence(receipt, slot)
    : undefined;
}

export function includesClockContinuation(
  receipt: Receipt,
  occurrenceId: string,
) {
  const rule = required(receipt);
  if (
    rule.grade === "planned" &&
    (receipt.clockRoute?.occupied || receipt.clockRoute?.newer)
  )
    return false;
  return rule.slots.some(
    (_slot, index) => slotOccurrence(receipt, index) === occurrenceId,
  );
}

export function summarizeClock(
  receipt: Receipt,
  saved: ClockSlot[] = [],
  observedSlot?: number,
) {
  const original = receipt.taskLink;
  if (!original || receipt.phase !== "done") return undefined;
  const { grade, slots, limitation } = required(receipt);
  const placements = slots.map((candidate, slot) => {
    const existing = saved.find(
      (item) =>
        item.slot === slot &&
        matchesClockCandidate(
          candidate,
          item.binding.interval,
          item.binding.before,
        ),
    );
    const occurrenceId = slotOccurrence(receipt, slot);
    return {
      ...candidate,
      slot,
      ...(occurrenceId ? { occurrenceId } : { taskId: original.taskId }),
      ...(existing && {
        taskId: existing.taskId,
        interval: existing.binding.interval,
        binding: existing.binding.token,
        ...(existing.binding.released && {
          releasedAt: existing.binding.released.observedAt,
        }),
        before: existing.binding.before,
        ...(existing.binding.history?.some(({ witness }) => witness) && {
          historicalWitnesses: existing.binding.history.flatMap(
            ({ witness }) => (witness ? [witness.observedAt] : []),
          ),
        }),
        ...(existing.witness && {
          witnessedAt: existing.witness.observedAt,
          current: observedSlot === slot,
        }),
      }),
    };
  });
  const complete =
    placements.length > 0 &&
    placements.every(({ witnessedAt }) => witnessedAt !== undefined);
  return {
    state: complete
      ? ("witnessed" as const)
      : grade === "planned" &&
          (receipt.clockRoute?.newer || receipt.clockRoute?.occupied)
        ? ("superseded" as const)
        : ("pending" as const),
    source: "computer-use" as const,
    grade,
    listId: original.listId,
    ...(limitation && { limitation }),
    slots: placements,
  };
}

export function clockPending(receipt: Receipt) {
  const limitation = required(receipt).limitation;
  if (limitation === "ambiguous-continuation")
    return new FinishProblem(
      "conflict",
      "native-clock-continuation-reconciliation",
      "Keep the prior Task and native interval for each evidenced spell. Reconcile changed or removed spells before placing any replacement Task.",
    );
  if (limitation === "ambiguous-intervals")
    return new FinishProblem(
      "conflict",
      "native-clock-ambiguous",
      "Reconcile the overlapping timed work before editing this Task.",
    );
  return new FinishProblem(
    "pending",
    "native-clock-pending",
    limitation === "missing-actual-interval"
      ? "Keep the settled coursework and Task. Supply an evidenced actual interval before placing an actual time in the native Task editor."
      : limitation
        ? "Keep the original split evidence. Resolve the overlap or uneditable native interval before placement."
        : "Use computer use in signed-in Chrome on the authorized Mac mini. Prepare the exact Task interval and attest both boundaries after reopening it.",
  );
}

function conflict(code: string, next: string): never {
  throw new FinishProblem("conflict", code, next);
}

function mismatch() {
  return conflict(
    "native-clock-mismatch",
    "Read the current Finish revision and the same native Task. Match the required interval exactly.",
  );
}

function assertFresh(observedAt: string) {
  const age = Date.now() - Date.parse(observedAt);
  if (!(age >= -60_000 && age <= 15 * 60_000))
    throw new FinishProblem(
      "pending",
      "native-clock-observation-stale",
      "Reopen the same native Task editor and record a fresh observation.",
    );
}

export async function applyClock(
  request: ClockRequest,
  receipt: Receipt,
  clock: ClockStore,
  tasks: TaskPort,
  recheckAuthority: () => Promise<void>,
  displacedRevision = false,
) {
  const original = receipt.taskLink;
  if (
    !original ||
    receipt.phase !== "done" ||
    receipt.digest !== request.digest
  )
    return mismatch();
  if (request.stage === "release") {
    if (
      !displacedRevision &&
      !receipt.clockRoute?.newer &&
      !receipt.clockRoute?.occupied
    )
      return mismatch();
    const slot = clock
      .read(receipt.digest)
      .find((item) => item.slot === request.slot);
    if (
      !slot ||
      slot.witness ||
      slot.taskId !== request.taskId ||
      slot.binding.token !== request.binding ||
      !sameNativeInterval(slot.binding.interval, request.interval) ||
      sameNativeInterval(request.interval, request.observed)
    )
      return mismatch();
    assertFresh(request.observedAt);
    if (Date.parse(request.observedAt) < Date.parse(slot.binding.observedAt))
      return mismatch();
    const [readback] = await tasks.nativeObservations(receipt, [
      coordinates(receipt, slot),
    ]);
    if (
      !readback ||
      (request.observed !== null &&
        nativeDay(request.observed) !== readback.task.doDate) ||
      (slot.binding.status !== undefined &&
        (readback.task.status !== slot.binding.status ||
          readback.task.completedAt !== slot.binding.completedAt))
    )
      return mismatch();
    await recheckAuthority();
    return {
      saved: slot.binding.released
        ? clock.read(receipt.digest)
        : clock.release(receipt.digest, slot, {
            observed: request.observed,
            observedAt: request.observedAt,
            providerVersion: readback.providerVersion,
          }),
      task: readback.task,
    };
  }
  const { slots, grade, limitation } = required(receipt);
  if (limitation) throw clockPending(receipt);
  const route = clock.route(receipt);
  if (grade === "planned" && (route.newer || route.occupied))
    return conflict(
      "native-clock-newer-intent",
      "Preserve the Task. A later timing intent or protected actual-work interval takes precedence.",
    );
  const occurrenceId = slotOccurrence(receipt, request.slot);
  const originalSlot = occurrenceId === undefined;
  const candidate = slots[request.slot];
  if (!candidate) return mismatch();

  const link = { listId: original.listId, taskId: request.taskId };
  const saved = clock.read(receipt.digest);
  const existing = saved.find((item) => item.slot === request.slot);
  if (
    !matchesClockCandidate(
      candidate,
      request.interval,
      existing?.binding.before ??
        (request.stage === "prepare" ? request.before : null),
    )
  )
    return mismatch();
  if (
    originalSlot !== (request.taskId === original.taskId) ||
    (existing && existing.taskId !== request.taskId) ||
    saved.some(
      (item) => item.slot !== request.slot && item.taskId === request.taskId,
    )
  )
    return mismatch();
  if (clock.hasOtherPrepared(link.listId, link.taskId, receipt.digest))
    return conflict(
      "native-clock-edit-already-prepared",
      "Reconcile the already prepared native edit on this Task before binding another activity.",
    );

  assertFresh(request.observedAt);
  const priorWitnesses =
    request.stage === "witness" && saved.length === slots.length
      ? saved.filter((item) => item.slot !== request.slot && item.witness)
      : [];
  const [observed, ...priorObservations] = await tasks.nativeObservations(
    receipt,
    [
      { taskId: link.taskId, ...(occurrenceId && { occurrenceId }) },
      ...priorWitnesses.map((item) => coordinates(receipt, item)),
    ],
  );
  if (!observed) return mismatch();
  verifyWitnessedSlots(priorWitnesses, priorObservations);
  if (
    !originalSlot &&
    grade !== "planned" &&
    receipt.taskResult?.completedAt !== undefined &&
    observed.task.status !== "completed"
  )
    throw new FinishProblem(
      "pending",
      "native-clock-continuation-open",
      "Verify completion of this actual-work continuation once, preserving the original Task and its completion timestamp.",
    );
  await recheckAuthority();

  if (request.stage === "prepare") {
    if (request.before && nativeDay(request.before) !== observed.task.doDate)
      return mismatch();
    if (existing) {
      if (
        (existing.binding.status !== undefined &&
          (existing.binding.status !== observed.task.status ||
            existing.binding.completedAt !== observed.task.completedAt)) ||
        (request.before === null &&
          existing.binding.providerDay !== undefined &&
          (observed.task.doDate ?? null) !== existing.binding.providerDay) ||
        !sameNativeInterval(existing.binding.interval, request.interval) ||
        (!sameNativeInterval(existing.binding.before, request.before) &&
          !sameNativeInterval(existing.binding.interval, request.before))
      )
        return mismatch();
      if (existing.binding.providerIdentity === observed.providerIdentity)
        return { saved, task: observed.task };
      if (
        Date.parse(request.observedAt) <=
        Date.parse(existing.witness?.observedAt ?? existing.binding.observedAt)
      )
        return mismatch();
      const binding = nativeBinding(
        {
          ...request,
          before: existing.binding.before,
        },
        observed,
        link,
        existing.binding.replaceRef,
      );
      return {
        saved: clock.rebind(receipt.digest, existing, binding),
        task: observed.task,
      };
    }
    const previous = clock.previous(link.listId, link.taskId, receipt.digest);
    let approvedReplacement: string | undefined;
    if (
      (request.before !== null || previous !== undefined) &&
      !sameNativeInterval(request.before, request.interval) &&
      !(previous && sameNativeInterval(previous.interval, request.before))
    ) {
      const replacementObservation = sha256(
        JSON.stringify([
          receipt.digest,
          request.slot,
          link,
          request.before,
          request.interval,
          observed.providerVersion,
        ]),
      );
      if (
        !request.replaceRef ||
        request.replacementObservation !== replacementObservation
      )
        throw new FinishProblem(
          "conflict",
          "native-clock-manual-edit",
          "Preserve the observed placement. If the owner explicitly approves replacing this exact interval, supply the approval reference and this observation token.",
          replacementObservation,
        );
      approvedReplacement = request.replaceRef;
    }
    return {
      saved: clock.bind(receipt.digest, slots.length, {
        ...link,
        slot: request.slot,
        binding: nativeBinding(request, observed, link, approvedReplacement),
      }),
      task: observed.task,
    };
  }

  if (
    !existing ||
    existing.binding.token !== request.binding ||
    !sameNativeInterval(existing.binding.interval, request.interval) ||
    Date.parse(request.observedAt) < Date.parse(existing.binding.observedAt) ||
    (existing.witness &&
      Date.parse(request.observedAt) <
        Date.parse(existing.witness.observedAt)) ||
    existing.binding.providerIdentity !== observed.providerIdentity ||
    observed.task.doDate !== nativeDay(request.interval)
  )
    return mismatch();

  return {
    saved: clock.witness(receipt.digest, request.slot, {
      observedAt: request.observedAt,
      providerVersion: observed.providerVersion,
    }),
    task: observed.task,
    observedSlot: request.slot,
  };
}

type NativeObservation = Awaited<
  ReturnType<TaskPort["nativeObservations"]>
>[number];

function nativeBinding(
  request: Extract<ClockRequest, { stage: "prepare" }>,
  observed: NativeObservation,
  link: { listId: string; taskId: string },
  replaceRef?: string,
) {
  const { interval, before, observedAt } = request;
  const binding = {
    interval,
    before,
    observedAt,
    providerIdentity: observed.providerIdentity,
    status: observed.task.status,
    providerDay: observed.task.doDate ?? null,
    ...(observed.task.completedAt && {
      completedAt: observed.task.completedAt,
    }),
    ...(replaceRef && { replaceRef }),
  };
  return {
    ...binding,
    token: sha256(
      JSON.stringify([request.digest, request.slot, link, binding]),
    ),
  };
}

function coordinates(receipt: Receipt, item: ClockSlot) {
  const occurrenceId = slotOccurrence(receipt, item.slot);
  return { taskId: item.taskId, ...(occurrenceId && { occurrenceId }) };
}

function verifyWitnessedSlots(
  saved: ClockSlot[],
  observations: NativeObservation[],
) {
  for (const [index, item] of saved.entries()) {
    const observed = observations[index];
    if (
      observed?.task.doDate !== nativeDay(item.binding.interval) ||
      observed.providerIdentity !== item.binding.providerIdentity
    )
      conflict(
        "native-clock-provider-drift",
        "Preserve the Task. Reopen the exact native Task and reconcile the saved placement before continuing.",
      );
  }
}

export async function verifyClockReceipt(receipt: Receipt, tasks: TaskPort) {
  const saved = receipt.clockSlots?.filter((item) => item.witness) ?? [];
  const originalTaskId = receipt.taskLink?.taskId;
  if (!saved.length || !originalTaskId) return;
  const originalWitness = saved.some((item) => item.taskId === originalTaskId);
  const observations = await tasks.nativeObservations(receipt, [
    ...saved.map((item) => coordinates(receipt, item)),
    ...(originalWitness ? [] : [{ taskId: originalTaskId }]),
  ]);
  verifyWitnessedSlots(saved, observations);
  return observations.find(({ task }) => task.taskId === originalTaskId)?.task;
}
