import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { OperationalError } from "../operational-error.js";
import { readCalendarPromotionRecords } from "./file-calendar-promotion-journal.js";
import { parseStoredCalendarProposal } from "./parse-stored-calendar-proposal.js";
import {
  isJsonObject,
  isMissingFile,
  replacePrivateCalendarJson,
} from "./private-calendar-json.js";
import type { CalendarProposalStore, OwnedCalendarRole } from "./types.js";

export async function withCalendarStateOwner<T>(
  stateRoot: string,
  run: () => Promise<T>,
): Promise<T> {
  const owned = await withJournalMutationOwner(
    { stateRoot, journalPath: pendingProposalsPath(stateRoot) },
    run,
  );
  if (owned.kind === "refused")
    throw new OperationalError(
      "operational-failure",
      owned.reason === "busy"
        ? "Another Calendar command owns this workspace; retry after it finishes."
        : owned.evidence,
    );
  return owned.value;
}

export function createFileCalendarProposalStore(
  stateRoot: string,
): CalendarProposalStore {
  const target = pendingProposalsPath(stateRoot);
  const transition = async (
    proposalId: string,
    fields: Record<string, unknown>,
  ): Promise<void> => {
    const value = await readProposalState(stateRoot);
    const index = value.proposals.findIndex(
      (proposal) => isJsonObject(proposal) && proposal.id === proposalId,
    );
    const original = value.proposals[index];
    if (!isJsonObject(original))
      throw new OperationalError(
        "invalid-target",
        "The exact pending Calendar Proposal is no longer present.",
      );
    value.proposals[index] = { ...original, ...fields };
    await replacePrivateCalendarJson(
      target,
      "pending-proposals",
      { schemaVersion: 1, proposals: value.proposals },
      { durable: true },
    );
  };
  return {
    markAdmitted: async (proposalId, admittedPlanDigest) =>
      await transition(proposalId, {
        admittedPlanDigest,
        firstWriteRejected: undefined,
      }),
    markFirstWriteRejected: async (proposalId) =>
      await transition(proposalId, { firstWriteRejected: true }),
    readRecentAdmission: async (idempotencyKey) => {
      const { proposals } = await readProposalState(stateRoot);
      const receipt = (await readCalendarPromotionRecords(stateRoot)).find(
        (record) => record.idempotencyKey === idempotencyKey,
      );
      if (receipt !== undefined)
        throw new OperationalError(
          "invalid-target",
          proposals.some(
            (proposal) =>
              isJsonObject(proposal) && proposal.id === receipt.proposalId,
          )
            ? `This Calendar intent already has a promotion receipt. Retry Proposal ${receipt.proposalId} to reconcile its verified effects.`
            : `Calendar Proposal ${receipt.proposalId} has a promotion receipt but its review is missing. Reconcile the receipt and live Calendar effects.`,
        );
      const admission = proposals.find(
        (candidate) =>
          isJsonObject(candidate) &&
          candidate.idempotencyKey === idempotencyKey &&
          candidate.admittedPlanDigest !== undefined,
      );
      return admission === undefined
        ? undefined
        : parseStoredCalendarProposal(admission);
    },
    markPromoted: async (proposalId) =>
      await transition(proposalId, {
        status: "promoted",
        staleReason: undefined,
      }),
    markStale: async (proposalId, reason) =>
      await transition(proposalId, {
        status: "stale",
        staleReason: reason,
        ...(reason === "live-item-deleted"
          ? { admittedPlanDigest: undefined, firstWriteRejected: undefined }
          : {}),
      }),
    read: async (proposalId) => {
      const value = await readProposalState(stateRoot);
      const proposal = value.proposals.find(
        (candidate) => isJsonObject(candidate) && candidate.id === proposalId,
      );
      return proposal === undefined
        ? undefined
        : parseStoredCalendarProposal(proposal);
    },
    writeCurrent: async (proposal) => {
      const { proposals } = await readProposalState(stateRoot);
      const records = await readCalendarPromotionRecords(stateRoot);
      const recordedIds = new Set(records.map(({ proposalId }) => proposalId));
      const stored = proposals.filter(isJsonObject);
      if (
        recordedIds.has(proposal.id) ||
        stored.some((current) => current.id === proposal.id) ||
        records.some(
          ({ idempotencyKey }) => idempotencyKey === proposal.idempotencyKey,
        )
      )
        throw new OperationalError(
          "invalid-target",
          "The new Calendar Proposal conflicts with a retained approval or receipt.",
        );
      const retained = stored.filter(
        (current) =>
          current.admittedPlanDigest !== undefined ||
          (typeof current.id === "string" && recordedIds.has(current.id)),
      );
      const admission = retained.find(
        (current) =>
          current.idempotencyKey === proposal.idempotencyKey &&
          current.admittedPlanDigest !== undefined,
      );
      if (admission !== undefined) {
        if (
          admission.id !== proposal.supersedes ||
          admission.firstWriteRejected !== true
        )
          throw new OperationalError(
            "invalid-target",
            "That Calendar intent already has an unfinished admitted publication; reconcile its retained evidence.",
          );
        admission.supersededBy = proposal.id;
      }
      await replacePrivateCalendarJson(
        target,
        "pending-proposals",
        { schemaVersion: 1, proposals: [proposal, ...retained] },
        { durable: true },
      );
    },
    markStaleForDeletedItems: async (deletedItems) => {
      if (deletedItems.length === 0) return;
      const value = await readProposalState(stateRoot);
      const deletedKeys = new Set(
        deletedItems.map(
          ({ calendarRole, calendarId, eventId }) =>
            `${calendarRole}\0${calendarId}\0${eventId}`,
        ),
      );
      const legacyDeletedKeys = new Set(
        deletedItems.map(
          ({ calendarRole, eventId }) => `${calendarRole}\0${eventId}`,
        ),
      );
      const exactDeletedKeys = new Set(
        deletedItems.map(
          ({ calendarId, eventId }) => `${calendarId}\0${eventId}`,
        ),
      );
      let changed = false;
      const proposals = value.proposals.map((proposal) => {
        if (
          !isJsonObject(proposal) ||
          proposal.status !== "ready" ||
          proposal.admittedPlanDigest !== undefined ||
          !hasDeletedSource(
            proposal,
            deletedKeys,
            exactDeletedKeys,
            legacyDeletedKeys,
          )
        ) {
          return proposal;
        }
        changed = true;
        return {
          ...proposal,
          status: "stale",
          staleReason: "live-item-deleted",
        };
      });
      if (!changed) return;
      await replacePrivateCalendarJson(
        target,
        "pending-proposals",
        { schemaVersion: 1, proposals },
        { durable: true },
      );
    },
  };
}

function hasDeletedSource(
  proposal: Record<string, unknown>,
  deletedKeys: ReadonlySet<string>,
  exactDeletedKeys: ReadonlySet<string>,
  legacyDeletedKeys: ReadonlySet<string>,
): boolean {
  const review = proposal.review;
  if (
    isJsonObject(review) &&
    review.schemaVersion === 2 &&
    Array.isArray(review.originals) &&
    review.originals.some(
      (original) =>
        isJsonObject(original) &&
        isJsonObject(original.ref) &&
        typeof original.ref.calendarId === "string" &&
        typeof original.ref.eventId === "string" &&
        exactDeletedKeys.has(
          `${original.ref.calendarId}\0${original.ref.eventId}`,
        ),
    )
  )
    return true;
  return (
    isDeletedDependency(proposal.sourceItem, deletedKeys, legacyDeletedKeys) ||
    (Array.isArray(proposal.liveVersions) &&
      proposal.liveVersions.some((version) =>
        isDeletedDependency(version, deletedKeys, legacyDeletedKeys),
      ))
  );
}

async function readProposalState(
  stateRoot: string,
): Promise<{ proposals: unknown[] }> {
  try {
    const value: unknown = JSON.parse(
      await readFile(pendingProposalsPath(stateRoot), "utf8"),
    );
    if (!isJsonObject(value) || !Array.isArray(value.proposals)) {
      throw invalidProposalState();
    }
    return { proposals: value.proposals };
  } catch (error) {
    if (isMissingFile(error)) return { proposals: [] };
    if (error instanceof OperationalError) throw error;
    throw invalidProposalState();
  }
}

function isDeletedDependency(
  value: unknown,
  deletedKeys: ReadonlySet<string>,
  legacyDeletedKeys: ReadonlySet<string>,
): boolean {
  if (!isJsonObject(value)) return false;
  const calendarRole = value.calendarRole;
  const eventId = value.eventId;
  const calendarId = value.calendarId;
  return (
    isOwnedCalendarRole(calendarRole) &&
    typeof eventId === "string" &&
    (typeof calendarId === "string"
      ? deletedKeys.has(`${calendarRole}\0${calendarId}\0${eventId}`)
      : legacyDeletedKeys.has(`${calendarRole}\0${eventId}`))
  );
}

function isOwnedCalendarRole(value: unknown): value is OwnedCalendarRole {
  return value === "Academic" || value === "Commitments" || value === "Routine";
}

function pendingProposalsPath(stateRoot: string): string {
  return join(stateRoot, "calendar", "pending-proposals.json");
}

function invalidProposalState(): OperationalError {
  return new OperationalError(
    "operational-failure",
    "The private pending Calendar Proposal state is invalid.",
  );
}
