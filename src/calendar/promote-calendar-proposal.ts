import { OperationalError } from "../operational-error.js";
import {
  eventContainsPatch,
  restorableEvent,
} from "./calendar-event-helpers.js";
import { calendarEventIdFor } from "./calendar-idempotency.js";
import { isMissingCalendarEvent } from "./calendar-mutation-state.js";
import {
  assessCalendarProposal,
  type CalendarAssessment,
  calendarContentMatches,
} from "./calendar-occupancy.js";
import { calendarStateDigest } from "./calendar-state-digest.js";
import { readCurrentCalendarMirrors } from "./read-current-calendar-mirrors.js";
import type {
  CalendarEvent,
  CalendarPromotionJournal,
  CalendarPromotionRecord,
  CalendarPromotionReport,
  CalendarPromotionWriter,
  CalendarProposalReader,
  CalendarProposalStore,
  CalendarRefreshReport,
  CalendarStoredProposal,
  OwnedCalendarMirror,
  OwnedCalendarMirrorStore,
  OwnedCalendarWorkspaceReader,
} from "./types.js";

type PromotionInput = {
  proposalId: string;
  proposalStore: CalendarProposalStore;
  writer: CalendarPromotionWriter;
  journal: CalendarPromotionJournal;
  refresh: () => Promise<CalendarRefreshReport>;
  reader: CalendarProposalReader;
  workspaceReader: OwnedCalendarWorkspaceReader;
  mirrorStore: OwnedCalendarMirrorStore;
};

export async function promoteCalendarProposal(
  input: PromotionInput,
): Promise<CalendarPromotionReport> {
  const proposal = await input.proposalStore.read(input.proposalId);
  if (proposal === undefined)
    throw new OperationalError(
      "invalid-target",
      "Calendar Promote requires an existing ready Proposal ID.",
    );
  if (proposal.supersededBy !== undefined)
    return refused(
      proposal.id,
      "stale",
      `Review replacement Calendar Proposal ${proposal.supersededBy} before promoting.`,
    );
  const recorded = await input.journal.find(proposal.id);
  if (
    recorded !== undefined &&
    (recorded.idempotencyKey !== proposal.idempotencyKey ||
      recorded.proposalId !== proposal.id ||
      (recorded.calendarId !== undefined &&
        recorded.calendarId !== proposal.target.calendarId))
  )
    return refused(
      proposal.id,
      "blocked",
      "Promotion receipt does not match the exact Calendar identity and intent.",
    );
  if (recorded === undefined && proposal.review?.schemaVersion !== 2)
    return stale(
      input,
      proposal.id,
      "Legacy Calendar Proposal requires re-preview. Its saved intervals, digest and counts cannot authorize publication.",
    );
  if (
    proposal.operation === "cancel" &&
    proposal.recurrenceScope === "entire-series" &&
    proposal.review?.inventories.length === 0
  ) {
    if (recorded !== undefined)
      return await reconcileLegacySeriesCancellation(input, proposal, recorded);
    if (proposal.admittedPlanDigest !== undefined)
      return refused(
        proposal.id,
        "blocked",
        "An admitted cancellation lacks its reviewed series inventory; reconcile its existing effects.",
      );
    return stale(
      input,
      proposal.id,
      "Calendar series cancellation requires re-preview for complete source inventory.",
    );
  }
  const deletionInvalidatedBeforeRefresh =
    proposal.status === "stale" && proposal.staleReason === "live-item-deleted";
  if (
    recorded === undefined &&
    proposal.status !== "ready" &&
    !deletionInvalidatedBeforeRefresh
  )
    throw new OperationalError(
      "invalid-target",
      "Calendar Promote requires an existing ready Proposal ID.",
    );
  if (recorded !== undefined && proposal.review?.schemaVersion !== 2)
    return await finalizeLegacyReceipt(
      input,
      proposal,
      recorded.eventIds ?? [recorded.eventId],
    );
  const refreshed = await input.refresh();
  if (refreshed.calendars.some(({ freshness }) => freshness === "stale"))
    return refused(
      proposal.id,
      "blocked",
      "Calendar Refresh must succeed before publication.",
    );
  const refreshedProposal = await input.proposalStore.read(proposal.id);
  const deletionInvalidatedAfterRefresh =
    refreshedProposal?.status === "stale" &&
    refreshedProposal.staleReason === "live-item-deleted";
  if (
    recorded === undefined &&
    refreshedProposal?.status !== "ready" &&
    !deletionInvalidatedAfterRefresh
  )
    return refused(
      proposal.id,
      "stale",
      "Proposal became ineligible during Calendar Refresh; prepare and review a new Proposal.",
    );
  const workspace = await input.workspaceReader.read();
  const mirrors = await readCurrentCalendarMirrors(
    input.mirrorStore,
    workspace,
  );
  const unrecordedSingularCancellation =
    recorded === undefined &&
    proposal.operation === "cancel" &&
    proposal.recurrenceScope !== "this-and-future"
      ? proposal
      : undefined;
  const sourceMirror = mirrors.find(
    ({ calendarId }) => calendarId === proposal.target.calendarId,
  );
  if (
    unrecordedSingularCancellation !== undefined &&
    proposal.admittedPlanDigest === undefined &&
    !sourceMirror?.items.some(
      ({ event }) =>
        event.id === unrecordedSingularCancellation.sourceItem.eventId,
    )
  )
    return stale(
      input,
      proposal.id,
      "The live item was deleted before an unrecorded cancellation; reconcile the retained tombstone.",
    );
  const reader: CalendarProposalReader = {
    ...input.reader,
    readEvent: input.reader.readEvent ?? input.writer.readEvent,
  };
  const assess = async () =>
    await assessCalendarProposal({
      proposal,
      workspace,
      mirrors,
      reader,
      promotion: true,
      ...(recorded === undefined ? {} : { completed: true }),
    });
  let assessment = await assess();
  if (
    recorded === undefined &&
    (deletionInvalidatedBeforeRefresh || deletionInvalidatedAfterRefresh) &&
    assessment.outcome === "ready" &&
    assessment.acceptedStepCount === 0
  )
    return refused(
      proposal.id,
      "stale",
      "A deleted dependency requires re-preview unless current provider state proves an exact accepted plan prefix.",
    );
  if (
    unrecordedSingularCancellation !== undefined &&
    assessment.outcome === "ready" &&
    assessment.acceptedStepCount > 0
  ) {
    if (proposal.admittedPlanDigest === undefined)
      return stale(
        input,
        proposal.id,
        "The live item was deleted before an unrecorded cancellation; reconcile the retained tombstone.",
      );
    if (
      !hasExactCancellationTombstone(
        sourceMirror,
        unrecordedSingularCancellation,
      )
    )
      return refused(
        proposal.id,
        "blocked",
        "An admitted cancellation requires its exact retained tombstone before recovery.",
        assessment,
      );
  }
  let admitted = proposal.admittedPlanDigest !== undefined;
  let firstWriteRejected = proposal.firstWriteRejected === true;
  if (
    recorded === undefined &&
    !admitted &&
    proposal.supersedes !== undefined &&
    assessment.outcome === "ready" &&
    assessment.acceptedStepCount > 0
  )
    return refused(
      proposal.id,
      "blocked",
      "Provider state changed after the rejected admission was replaced; reconcile the existing effects.",
      assessment,
    );
  if (recorded === undefined && admitted && assessment.outcome === "ready") {
    if (assessment.acceptedStepCount === 0 && !firstWriteRejected)
      return refused(
        proposal.id,
        "blocked",
        "The first admitted write has an indeterminate outcome; reconcile its retained evidence.",
        assessment,
      );
    if (assessment.acceptedStepCount > 0 && firstWriteRejected)
      return refused(
        proposal.id,
        "blocked",
        "Provider state changed despite rejecting the first admitted write; reconcile the existing effects.",
        assessment,
      );
  }
  while (assessment.outcome === "ready" && assessment.remainingStepCount > 0) {
    const accepted = assessment.acceptedStepCount;
    if (!admitted || firstWriteRejected) {
      await input.proposalStore.markAdmitted(
        proposal.id,
        assessment.review.planDigest,
      );
      admitted = true;
      firstWriteRejected = false;
    }
    let execution: Awaited<ReturnType<typeof assessment.executeNext>>;
    try {
      execution = await assessment.executeNext(input.writer);
    } catch (error) {
      if (accepted === 0 && isDefinitiveWriteRejection(error)) {
        await input.proposalStore.markFirstWriteRejected(proposal.id);
        throw new OperationalError(
          "operational-failure",
          "Calendar provider rejected the first admitted write; recheck the exact original state before retrying or re-previewing.",
        );
      }
      const afterFailure = await assess();
      if (afterFailure.outcome !== "ready")
        return {
          ...assessmentReport(proposal.id, afterFailure),
          outcome: "blocked",
          reason:
            "Provider call failed and current state cannot authorize another write; reconcile the existing effects. " +
            afterFailure.reason,
        };
      if (afterFailure.acceptedStepCount <= accepted)
        throw new OperationalError(
          "operational-failure",
          `Calendar provider write failed with ${accepted} accepted plan steps retained; no further writes attempted. ${error instanceof Error ? error.message : "Reconcile provider state before retrying."}`,
        );
      assessment = afterFailure;
      continue;
    }
    if (
      execution === "missing" &&
      unrecordedSingularCancellation !== undefined
    ) {
      await input.proposalStore.markStale(proposal.id, "live-item-deleted");
      return refused(
        proposal.id,
        "stale",
        "The source disappeared before the provider accepted the cancellation.",
        assessment,
      );
    }
    assessment = await assess();
    if (assessment.outcome === "stale")
      return {
        ...assessmentReport(proposal.id, assessment),
        outcome: "blocked",
        reason:
          "Provider readback differs from the exact assessed write; reconcile the existing effects before further publication.",
      };
    if (
      assessment.outcome === "ready" &&
      assessment.acceptedStepCount <= accepted
    )
      return refused(
        proposal.id,
        "blocked",
        "Provider did not accept the assessed write; no further steps were attempted.",
        assessment,
      );
  }
  if (assessment.outcome !== "ready") {
    if (recorded !== undefined && assessment.outcome === "stale")
      return refused(
        proposal.id,
        "blocked",
        `Completed receipt requires reconciliation. ${assessment.reason}`,
        assessment,
      );
    if (
      !admitted &&
      assessment.outcome === "stale" &&
      assessment.acceptedStepCount === 0
    )
      await input.proposalStore.markStale(proposal.id, "live-version-changed");
    return assessmentReport(proposal.id, assessment);
  }
  const eventIds = assessment.results.map(({ eventId }) => eventId);
  const eventId =
    eventIds[0] ??
    (proposal.operation === "cancel"
      ? proposal.sourceItem.eventId
      : proposal.id);
  if (
    recorded !== undefined &&
    (recorded.eventIds ?? [recorded.eventId]).join("\0") !==
      (eventIds.length === 0 ? [eventId] : eventIds).join("\0")
  )
    return refused(
      proposal.id,
      "blocked",
      "Completed receipt event identities do not match the approved plan.",
      assessment,
    );
  const verifiedEvents: CalendarEvent[] = [];
  for (const { matches, ...ref } of assessment.results) {
    const event = await input.writer.readEvent(ref);
    if (!matches(event))
      return refused(
        proposal.id,
        "blocked",
        "Final provider read differs from the exact approved plan.",
        assessment,
      );
    verifiedEvents.push(event);
  }
  const appended =
    recorded === undefined
      ? await input.journal.appendOnce({
          schemaVersion: 1,
          proposalId: proposal.id,
          eventId,
          ...(eventIds.length > 1 || proposal.operation === "bulk-create"
            ? { eventIds }
            : {}),
          idempotencyKey: proposal.idempotencyKey,
          calendarId: proposal.target.calendarId,
        })
      : false;
  const finalRefresh = await input.refresh();
  if (finalRefresh.calendars.some(({ freshness }) => freshness === "stale"))
    return refused(
      proposal.id,
      "blocked",
      "Approved effects were read back but the final Refresh is incomplete.",
      assessment,
    );
  const mirror = await input.mirrorStore.read(proposal.target.calendarRole);
  if (
    mirror?.freshness !== "fresh" ||
    mirror.calendarId !== proposal.target.calendarId ||
    assessment.results.some(
      (result) =>
        !mirror.items.some(
          (item) => item.access === "owned" && result.matches(item.event),
        ),
    )
  )
    return refused(
      proposal.id,
      "blocked",
      "Approved provider effects are missing from the refreshed Owned mirror.",
      assessment,
    );
  if (proposal.operation === "cancel") {
    if (proposal.recurrenceScope === "this-and-future") {
      if (
        !mirror.tombstones.some(
          ({ event }) => event.id === proposal.preview.event.id,
        )
      )
        await input.mirrorStore.write({
          ...mirror,
          tombstones: [
            ...mirror.tombstones,
            {
              access: "owned",
              deletedAt:
                mirror.lastSuccessfulRefresh ?? new Date().toISOString(),
              event: proposal.preview.event,
            },
          ],
        });
    } else if (!hasExactCancellationTombstone(mirror, proposal))
      return refused(
        proposal.id,
        "blocked",
        "Cancellation is not retained in the refreshed Calendar tombstones.",
        assessment,
      );
    if (
      proposal.recurrenceScope === "entire-series" &&
      !(await verifySeriesAbsence(input.reader, mirror, proposal))
    )
      return refused(
        proposal.id,
        "blocked",
        "The cancelled series or one of its members remains in Calendar after Refresh.",
        assessment,
      );
  }
  await input.proposalStore.markPromoted(proposal.id);
  return {
    schemaVersion: 1,
    command: "calendar promote",
    outcome: appended ? "promoted" : "retry",
    proposalId: proposal.id,
    ...(proposal.operation === "bulk-create"
      ? { verifiedEvents }
      : verifiedEvents[0] === undefined
        ? {}
        : { verifiedEvent: verifiedEvents[0] }),
  };
}

async function reconcileLegacySeriesCancellation(
  input: PromotionInput,
  proposal: Extract<CalendarStoredProposal, { operation: "cancel" }>,
  recorded: CalendarPromotionRecord,
): Promise<CalendarPromotionReport> {
  const { calendarRole, calendarId, eventId, versionDigest } =
    proposal.sourceItem;
  const original = proposal.review?.originals.find(
    ({ ref }) => ref.calendarId === calendarId && ref.eventId === eventId,
  )?.event;
  if (
    recorded.schemaVersion !== 1 ||
    recorded.calendarId !== calendarId ||
    recorded.eventId !== eventId ||
    (recorded.eventIds !== undefined &&
      (recorded.eventIds.length !== 1 || recorded.eventIds[0] !== eventId)) ||
    calendarId !== proposal.target.calendarId ||
    calendarRole !== proposal.target.calendarRole ||
    original?.recurrence === undefined ||
    original.recurringEventId !== undefined ||
    (original.organizer !== undefined && original.organizer.self !== true) ||
    versionDigest !== calendarStateDigest(original) ||
    versionDigest !== calendarStateDigest(proposal.preview.event)
  )
    return refused(
      proposal.id,
      "blocked",
      "Legacy cancellation receipt does not bind the exact Owned recurring master.",
    );
  const workspace = await input.workspaceReader.read();
  const calendars = await input.reader.listCalendars();
  if (
    workspace.ownedCalendarIds[calendarRole] !== calendarId ||
    calendars.filter(({ id }) => id === calendarId).length !== 1 ||
    calendars.find(({ id }) => id === calendarId)?.accessRole !== "owner"
  )
    return refused(
      proposal.id,
      "blocked",
      "Legacy cancellation requires current Owned calendar access.",
    );

  const refresh = await input.refresh();
  if (refresh.calendars.some(({ freshness }) => freshness === "stale"))
    return refused(
      proposal.id,
      "blocked",
      "Legacy cancellation Refresh is incomplete.",
    );
  const mirror = await input.mirrorStore.read(calendarRole);
  const retained = hasExactCancellationTombstone(mirror, proposal);
  if (
    mirror?.freshness !== "fresh" ||
    !retained ||
    !(await verifySeriesAbsence(input.reader, mirror, proposal))
  )
    return refused(
      proposal.id,
      "blocked",
      "Legacy cancellation requires its exact Owned tombstone and complete read-only series absence.",
    );

  await input.proposalStore.markPromoted(proposal.id);
  return {
    schemaVersion: 1,
    command: "calendar promote",
    outcome: "retry",
    proposalId: proposal.id,
  };
}

async function verifySeriesAbsence(
  reader: CalendarProposalReader,
  mirror: OwnedCalendarMirror,
  proposal: Extract<CalendarStoredProposal, { operation: "cancel" }>,
): Promise<boolean> {
  const { calendarId, eventId } = proposal.sourceItem;
  const remains = (event: CalendarEvent) =>
    event.status !== "cancelled" &&
    (event.id === eventId || event.recurringEventId === eventId);
  if (
    mirror.items.some(({ event }) => remains(event)) ||
    reader.listStoredEvents === undefined ||
    reader.readEvent === undefined
  )
    return false;
  try {
    const stored = await reader.listStoredEvents({ calendarId });
    if (stored.some(remains)) return false;
    try {
      const master = await reader.readEvent({ calendarId, eventId });
      return master.id === eventId && master.status === "cancelled";
    } catch (error) {
      return isMissingCalendarEvent(error);
    }
  } catch {
    return false;
  }
}

function isDefinitiveWriteRejection(error: unknown): boolean {
  const { response } = (error ?? {}) as { response?: { status?: unknown } };
  return (
    response?.status === 400 ||
    response?.status === 412 ||
    response?.status === 429
  );
}

function hasExactCancellationTombstone(
  mirror: OwnedCalendarMirror | undefined,
  proposal: Extract<CalendarStoredProposal, { operation: "cancel" }>,
): boolean {
  const { eventId, calendarId } = proposal.sourceItem;
  const original = proposal.review?.originals.find(
    ({ ref }) => ref.calendarId === calendarId && ref.eventId === eventId,
  );
  return (
    original !== undefined &&
    mirror?.calendarId === calendarId &&
    !mirror.items.some(({ event }) => event.id === eventId) &&
    mirror.tombstones.some(
      ({ access, event }) =>
        access !== "invited-read-only" &&
        event.id === eventId &&
        calendarStateDigest(event) === calendarStateDigest(original.event),
    )
  );
}

async function finalizeLegacyReceipt(
  input: PromotionInput,
  proposal: CalendarStoredProposal,
  eventIds: string[],
): Promise<CalendarPromotionReport> {
  const events: CalendarEvent[] = [];
  for (const eventId of eventIds) {
    let event: CalendarEvent;
    try {
      event = await input.writer.readEvent({
        calendarId: proposal.target.calendarId,
        eventId,
      });
    } catch {
      return refused(
        proposal.id,
        "blocked",
        "Legacy receipt could not be verified read-only; reconcile the existing effects.",
      );
    }
    if (proposal.operation === "create" || proposal.operation === "restore") {
      const expected =
        proposal.operation === "restore"
          ? restorableEvent(proposal.intendedEvent, proposal.idempotencyKey)
          : { ...proposal.intendedEvent, id: eventId };
      if (
        eventId !== calendarEventIdFor(proposal.idempotencyKey) ||
        !calendarContentMatches(event, expected)
      )
        return refused(
          proposal.id,
          "blocked",
          "Legacy receipt content differs from the approved effect.",
        );
    } else if (
      proposal.operation === "update" ||
      proposal.operation === "move"
    ) {
      if (!eventContainsPatch(event, proposal.patch))
        return refused(
          proposal.id,
          "blocked",
          "Legacy receipt patch differs from the approved effect.",
        );
    } else
      return refused(
        proposal.id,
        "blocked",
        "Legacy receipt requires read-only reconciliation; re-preview before further writes.",
      );
    events.push(event);
  }
  const refreshed = await input.refresh();
  if (refreshed.calendars.some(({ freshness }) => freshness === "stale"))
    return refused(
      proposal.id,
      "blocked",
      "Legacy receipt Refresh is incomplete.",
    );
  const mirror = await input.mirrorStore.read(proposal.target.calendarRole);
  if (
    events.some(
      (event) =>
        !mirror?.items.some(
          (item) =>
            item.event.id === event.id &&
            calendarContentMatches(item.event, event),
        ),
    )
  )
    return refused(
      proposal.id,
      "blocked",
      "Legacy receipt is absent from the refreshed mirror.",
    );
  await input.proposalStore.markPromoted(proposal.id);
  return {
    schemaVersion: 1,
    command: "calendar promote",
    outcome: "retry",
    proposalId: proposal.id,
    ...(events[0] !== undefined && events.length === 1
      ? { verifiedEvent: events[0] }
      : { verifiedEvents: events }),
  };
}

async function stale(
  input: PromotionInput,
  proposalId: string,
  reason: string,
): Promise<CalendarPromotionReport> {
  await input.proposalStore.markStale(proposalId, "live-version-changed");
  return refused(proposalId, "stale", reason);
}
function assessmentReport(
  proposalId: string,
  assessment: Exclude<CalendarAssessment, { outcome: "ready" }>,
): CalendarPromotionReport {
  return {
    ...refused(proposalId, assessment.outcome, assessment.reason),
    acceptedStepCount: assessment.acceptedStepCount,
    remainingStepCount: assessment.remainingStepCount,
  };
}
function refused(
  proposalId: string,
  outcome: "blocked" | "stale",
  reason: string,
  progress?: Pick<
    CalendarAssessment,
    "acceptedStepCount" | "remainingStepCount"
  >,
): CalendarPromotionReport {
  return {
    schemaVersion: 1,
    command: "calendar promote",
    outcome,
    proposalId,
    reason,
    ...(progress === undefined
      ? {}
      : {
          acceptedStepCount: progress.acceptedStepCount,
          remainingStepCount: progress.remainingStepCount,
        }),
  };
}
