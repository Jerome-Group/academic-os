import assert from "node:assert/strict";
import { it } from "node:test";

import { compilePlan } from "../../src/calendar/calendar-mutation-plan.js";
import { createCalendarProposal } from "../../src/calendar/create-calendar-proposal.js";
import { refreshOwnedCalendars } from "../../src/calendar/refresh-owned-calendars.js";
import {
  type CalendarEvent,
  type CalendarProposal,
  type CalendarProposalStore,
  OWNED_CALENDAR_ROLES,
  type OwnedCalendarMirror,
  type OwnedCalendarWorkspace,
} from "../../src/calendar/types.js";

const workspace: OwnedCalendarWorkspace = {
  schemaVersion: 1,
  defaultTimezone: "Asia/Singapore",
  managementHorizon: "2026-01-01T00:00:00Z",
  ownedCalendarIds: {
    Academic: "academic",
    Commitments: "commitments",
    Routine: "routine",
  },
};
const calendars = OWNED_CALENDAR_ROLES.map((role) => ({
  id: workspace.ownedCalendarIds[role],
  summary: role,
  accessRole: "owner",
  timeZone: "Asia/Singapore",
}));

function fixtures(events: CalendarEvent[]) {
  const mirrors = new Map(
    OWNED_CALENDAR_ROLES.map((role) => [
      role,
      {
        schemaVersion: 1,
        role,
        calendarId: workspace.ownedCalendarIds[role],
        managementHorizon: workspace.managementHorizon,
        freshness: "fresh",
        syncToken: "old",
        syncQuery: { singleEvents: false, showDeleted: true },
        lastSuccessfulRefresh: "2026-09-26T00:00:00Z",
        items:
          role === "Academic"
            ? events.map((event) => ({
                actualCalendarRole: role,
                access:
                  event.organizer?.self === false
                    ? "invited-read-only"
                    : "owned",
                event,
              }))
            : [],
        tombstones: [],
      } as OwnedCalendarMirror,
    ]),
  );
  let proposal: CalendarProposal | undefined;
  const proposalStore: CalendarProposalStore = {
    read: async () => proposal,
    writeCurrent: async (value) => {
      proposal = value;
    },
    markAdmitted: async () => {},
    markFirstWriteRejected: async () => {},
    readRecentAdmission: async () => undefined,
    markPromoted: async () => {},
    markStale: async () => {},
    markStaleForDeletedItems: async () => {},
  };
  const mirrorStore = {
    read: async (role: OwnedCalendarMirror["role"]) => mirrors.get(role),
    write: async (mirror: OwnedCalendarMirror) => {
      mirrors.set(mirror.role, mirror);
    },
  };
  return { mirrors, mirrorStore, proposalStore, proposal: () => proposal };
}

it("retains invited access on a sparse deletion tombstone and refuses its restoration", async () => {
  const fixture = fixtures([
    { id: "invitation", summary: "Invited", organizer: { self: false } },
  ]);
  await refreshOwnedCalendars({
    managementHorizon: workspace.managementHorizon,
    workspaceReader: { read: async () => workspace },
    mirrorStore: fixture.mirrorStore,
    proposalStore: fixture.proposalStore,
    reader: {
      listEventChanges: async ({ calendarId }) => ({
        events:
          calendarId === "academic"
            ? [{ id: "invitation", status: "cancelled" }]
            : [],
        nextSyncToken: "new",
      }),
    },
    refreshedAt: "2026-09-26T00:00:00Z",
  });
  assert.equal(
    fixture.mirrors.get("Academic")?.tombstones[0]?.access,
    "invited-read-only",
  );
  await assert.rejects(
    createCalendarProposal({
      value: {
        schemaVersion: 1,
        source: { kind: "manual", reference: "restore" },
        item: {
          operation: "restore",
          calendarRole: "Academic",
          eventId: "invitation",
        },
      },
      workspaceReader: { read: async () => workspace },
      mirrorStore: fixture.mirrorStore,
      proposalStore: fixture.proposalStore,
      reader: {
        listCalendars: async () => [],
        listEventOccurrences: async () => [],
      },
    }),
    /Invited events cannot be restored/u,
  );
});

it("binds all all-day exceptions and replays only the future exception", async () => {
  const fixture = fixtures([
    {
      id: "master",
      recurrence: ["RRULE:FREQ=DAILY;COUNT=10"],
      start: { date: "2026-10-01" },
      end: { date: "2026-10-02" },
    },
    {
      id: "past",
      recurringEventId: "master",
      originalStartTime: { date: "2026-10-02" },
      start: { date: "2026-10-02" },
    },
    {
      id: "split",
      recurringEventId: "master",
      originalStartTime: { date: "2026-10-03" },
      start: { date: "2026-10-03" },
      end: { date: "2026-10-04" },
    },
    {
      id: "future",
      recurringEventId: "master",
      originalStartTime: { date: "2026-10-04" },
      start: { date: "2026-10-05" },
      end: { date: "2026-10-06" },
    },
  ]);
  const result = await propose(fixture, "split");
  assert.equal(result.outcome, "ready");
  const proposal = fixture.proposal();
  assert.ok(proposal?.operation === "update");
  const review = proposal.review;
  assert.ok(review);
  assert.deepEqual(
    review.inventories[0]?.events.map(({ id }) => id),
    ["future", "master", "past", "split"],
  );
  const plan = compilePlan(
    proposal,
    workspace,
    calendars,
    review.originals,
    review.inventories,
  );
  const replay = plan.steps.filter(({ ref }) => "seriesId" in ref);
  assert.deepEqual(
    replay.map(({ kind, ref }) => [
      kind,
      "originalStart" in ref && ref.originalStart,
    ]),
    [["patch", "2026-10-04"]],
  );
  const [step] = replay;
  assert.ok(step?.kind === "patch");
  assert.deepEqual(step.patch.start, { date: "2026-10-05" });
  assert.deepEqual(step.patch.end, { date: "2026-10-06" });
});

it("refuses future exceptions whose original anchors cannot map exactly", async () => {
  const fixture = fixtures([
    {
      id: "master",
      recurrence: ["RRULE:FREQ=DAILY;COUNT=10"],
      start: {
        dateTime: "2026-10-01T10:00:00+08:00",
        timeZone: "Asia/Singapore",
      },
      end: {
        dateTime: "2026-10-01T11:00:00+08:00",
        timeZone: "Asia/Singapore",
      },
    },
    {
      id: "split",
      recurringEventId: "master",
      originalStartTime: { dateTime: "2026-10-03T10:00:00+08:00" },
      start: { dateTime: "2026-10-03T10:00:00+08:00" },
      end: { dateTime: "2026-10-03T11:00:00+08:00" },
    },
    {
      id: "later",
      recurringEventId: "master",
      originalStartTime: { dateTime: "2026-10-03T03:00:00Z" },
    },
    {
      id: "earlier",
      recurringEventId: "master",
      originalStartTime: { dateTime: "2026-10-03T09:00:00+09:00" },
    },
  ]);
  await assert.rejects(
    propose(fixture, "split"),
    /unsupported|no exact replacement/u,
  );
});

async function propose(fixture: ReturnType<typeof fixtures>, eventId: string) {
  return await createCalendarProposal({
    value: {
      schemaVersion: 1,
      source: { kind: "manual", reference: "edit" },
      item: {
        operation: "update",
        calendarRole: "Academic",
        eventId,
        recurrenceScope: "this-and-future",
        patch: { summary: "Updated" },
      },
    },
    workspaceReader: { read: async () => workspace },
    mirrorStore: fixture.mirrorStore,
    proposalStore: fixture.proposalStore,
    reader: {
      listCalendars: async () => calendars,
      listStoredEvents: async () =>
        fixture.mirrors.get("Academic")?.items.map(({ event }) => event) ?? [],
      listEventOccurrences: async () => [],
    },
  });
}
