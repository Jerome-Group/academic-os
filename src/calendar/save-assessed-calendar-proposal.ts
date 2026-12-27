import { randomBytes } from "node:crypto";
import { OperationalError } from "../operational-error.js";
import {
  assessCalendarProposal,
  hasExactUnpublishedPreimage,
} from "./calendar-occupancy.js";
import type {
  CalendarListEntry,
  CalendarProposalCandidate,
  CalendarProposalReader,
  CalendarProposalStore,
  CalendarProposeReport,
  OwnedCalendarMirror,
  OwnedCalendarWorkspace,
} from "./types.js";

export async function saveAssessedCalendarProposal(input: {
  proposal: CalendarProposalCandidate;
  workspace: OwnedCalendarWorkspace;
  reader: CalendarProposalReader;
  mirrors: OwnedCalendarMirror[];
  previewCalendars?: CalendarListEntry[];
  proposalStore: CalendarProposalStore;
}): Promise<CalendarProposeReport> {
  const admission = await input.proposalStore.readRecentAdmission(
    input.proposal.idempotencyKey,
  );
  if (
    admission !== undefined &&
    !(await hasExactUnpublishedPreimage({ ...input, proposal: admission }))
  )
    throw new OperationalError(
      "invalid-target",
      "That Calendar intent already has an unfinished admitted publication; reconcile its retained evidence.",
    );
  const candidate = {
    ...input.proposal,
    id: `proposal-${randomBytes(12).toString("hex")}`,
    ...(admission === undefined ? {} : { supersedes: admission.id }),
  };
  const assessment = await assessCalendarProposal({
    ...input,
    proposal: candidate,
  });
  if (admission !== undefined && assessment.acceptedStepCount > 0)
    throw new OperationalError(
      "invalid-target",
      "Calendar state changed during re-preview; reconcile the retained admission.",
    );
  if (assessment.outcome !== "ready") {
    const proposal = { ...candidate };
    delete proposal.status;
    return {
      schemaVersion: 1,
      command: "calendar propose",
      outcome: "blocked",
      proposal,
      conflicts: assessment.conflicts,
      warnings: assessment.warnings,
      workspace: "not-written",
    };
  }
  const intervals = assessment.review.coverage.occurrences.map(
    ({ interval }) => interval,
  );
  const interval =
    intervals.length === 0 || assessment.review.coverage.reason === "milestone"
      ? null
      : {
          start: new Date(
            Math.min(...intervals.map(({ start }) => Date.parse(start))),
          ).toISOString(),
          end: new Date(
            Math.max(...intervals.map(({ end }) => Date.parse(end))),
          ).toISOString(),
        };
  const proposal = {
    ...candidate,
    status: "ready" as const,
    review: assessment.review,
  };
  proposal.relevantAvailabilityVersion.digest = assessment.review.binding;
  if (proposal.operation !== "cancel")
    proposal.relevantAvailabilityVersion.checkedCalendarCount =
      assessment.checkedCalendarCount;
  if (proposal.operation === "bulk-create")
    proposal.relevantAvailabilityVersion.intervals = intervals;
  else if (proposal.operation !== "cancel")
    proposal.relevantAvailabilityVersion.interval = interval;
  if (proposal.operation !== "cancel")
    proposal.conflictSummary = {
      blockers: assessment.conflicts.length,
      warnings: assessment.warnings.length,
    };
  await input.proposalStore.writeCurrent(proposal);
  return {
    schemaVersion: 1,
    command: "calendar propose",
    outcome: "ready",
    proposal,
    conflicts: assessment.conflicts,
    warnings: assessment.warnings,
    workspace: "written",
  };
}
