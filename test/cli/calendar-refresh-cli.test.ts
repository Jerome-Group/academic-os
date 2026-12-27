import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  readMirror,
  readProvider,
  runCalendarRefresh,
  setupFixture,
  writeProvider,
} from "../support/calendar-refresh-fixture.js";

describe("academic-os calendar refresh", () => {
  it("advances successful calendars while a failed calendar keeps last-good stale state", async (t) => {
    const fixture = await setupFixture(t);
    const initial = await runCalendarRefresh(fixture, "--json");
    assert.equal(initial.exitCode, 0, JSON.stringify(initial));
    const lastGoodCommitments = await readMirror(fixture, "commitments");
    const provider = await readProvider(fixture);
    provider.eventReadFailures = ["commitments-id"];
    provider.incrementalEvents = {
      "academic-id": {
        "academic-sync-1": [
          {
            id: "new-class",
            summary: "New class",
            start: { dateTime: "2026-08-08T09:00:00+08:00" },
            end: { dateTime: "2026-08-08T10:00:00+08:00" },
          },
        ],
      },
      "routine-id": { "routine-sync-1": [] },
    };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, provider);

    const result = await runCalendarRefresh(fixture, "--json");

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partially-refreshed");
    const academic = await readMirror(fixture, "academic");
    const commitments = await readMirror(fixture, "commitments");
    const routine = await readMirror(fixture, "routine");
    assert.deepEqual(
      report.calendars.map(
        ({
          role,
          freshness,
          lastSuccessfulRefresh,
        }: Record<string, unknown>) => ({
          role,
          freshness,
          lastSuccessfulRefresh,
        }),
      ),
      [
        {
          role: "Academic",
          freshness: "fresh",
          lastSuccessfulRefresh: academic.lastSuccessfulRefresh,
        },
        {
          role: "Commitments",
          freshness: "stale",
          lastSuccessfulRefresh: lastGoodCommitments.lastSuccessfulRefresh,
        },
        {
          role: "Routine",
          freshness: "fresh",
          lastSuccessfulRefresh: routine.lastSuccessfulRefresh,
        },
      ],
    );

    assert.equal(academic.syncToken, "academic-sync-2");
    assert.equal(academic.items.length, 4);
    assert.equal(commitments.freshness, "stale");
    assert.equal(commitments.syncToken, "commitments-sync-1");
    assert.equal(
      commitments.lastSuccessfulRefresh,
      lastGoodCommitments.lastSuccessfulRefresh,
    );
    assert.deepEqual(commitments.items, lastGoodCommitments.items);
    assert.equal(routine.syncToken, "routine-sync-2");
  });

  it("retains deletion tombstones and marks dependent Proposals stale", async (t) => {
    const fixture = await setupFixture(t);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);
    await writeFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      `${JSON.stringify({
        schemaVersion: 1,
        proposals: [
          {
            id: "dependent",
            status: "ready",
            liveVersions: [
              {
                calendarRole: "Academic",
                eventId: "class",
                etag: "class-v1",
              },
            ],
          },
          {
            id: "unrelated",
            status: "ready",
            liveVersions: [
              {
                calendarRole: "Routine",
                eventId: "exercise",
                etag: "exercise-v1",
              },
            ],
          },
        ],
      })}\n`,
    );
    const provider = await readProvider(fixture);
    provider.incrementalEvents = {
      "academic-id": {
        "academic-sync-1": [{ id: "class", status: "cancelled" }],
      },
      "commitments-id": { "commitments-sync-1": [] },
      "routine-id": { "routine-sync-1": [] },
    };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, provider);

    const result = await runCalendarRefresh(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const academic = await readMirror(fixture, "academic");
    assert.equal(
      academic.items.some(
        ({ event }) => (event as { id: string }).id === "class",
      ),
      false,
    );
    assert.equal(academic.tombstones.length, 2);
    assert.deepEqual(
      academic.tombstones.find(
        ({ event }) => (event as { id: string }).id === "class",
      ),
      {
        access: "owned",
        deletedAt: academic.lastSuccessfulRefresh,
        event: fixture.events["academic-id"]?.[0],
      },
    );
    const proposals = JSON.parse(
      await readFile(
        join(fixture.calendarRoot, "pending-proposals.json"),
        "utf8",
      ),
    );
    assert.equal(proposals.proposals[0].status, "stale");
    assert.equal(proposals.proposals[0].staleReason, "live-item-deleted");
    assert.equal(proposals.proposals[1].status, "ready");
  });

  it("recovers an expired token with a paginated forward read without losing private state", async (t) => {
    const fixture = await setupFixture(t);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);
    const pendingProposals = {
      schemaVersion: 1,
      proposals: [{ id: "pending-create", status: "ready" }],
    };
    await writeFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      `${JSON.stringify(pendingProposals)}\n`,
    );
    const providerAfterInitial = await readProvider(fixture);
    providerAfterInitial.incrementalEvents = {
      "academic-id": {
        "academic-sync-1": [{ id: "class", status: "cancelled" }],
      },
      "commitments-id": { "commitments-sync-1": [] },
      "routine-id": { "routine-sync-1": [] },
    };
    providerAfterInitial.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, providerAfterInitial);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);

    const provider = await readProvider(fixture);
    provider.expiredSyncTokens = ["academic-sync-2"];
    provider.events = {
      ...fixture.events,
      "academic-id": fixture.events["academic-id"]?.slice(1) ?? [],
    };
    provider.incrementalEvents = {
      "commitments-id": { "commitments-sync-2": [] },
      "routine-id": { "routine-sync-2": [] },
    };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-3",
      "commitments-id": "commitments-sync-3",
      "routine-id": "routine-sync-3",
    };
    await writeProvider(fixture, provider);

    const result = await runCalendarRefresh(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const academic = await readMirror(fixture, "academic");
    assert.equal(academic.syncToken, "academic-sync-3");
    assert.equal(academic.items.length, 2);
    assert.equal(academic.tombstones.length, 2);
    assert.ok(
      academic.tombstones.some(
        ({ event }) => (event as { id: string }).id === "class",
      ),
    );
    assert.deepEqual(
      JSON.parse(
        await readFile(
          join(fixture.calendarRoot, "pending-proposals.json"),
          "utf8",
        ),
      ),
      pendingProposals,
    );
    const requests = (await readProvider(fixture)).requests;
    const recoveryRequests = requests.slice(-5);
    assert.deepEqual(
      recoveryRequests.map(({ params }) => ({
        pageToken: params.pageToken,
        syncToken: params.syncToken,
        timeMin: params.timeMin,
      })),
      [
        {
          pageToken: undefined,
          syncToken: "academic-sync-2",
          timeMin: undefined,
        },
        {
          pageToken: undefined,
          syncToken: undefined,
          timeMin: "2026-08-01T00:00:00.000Z",
        },
        {
          pageToken: "2",
          syncToken: undefined,
          timeMin: "2026-08-01T00:00:00.000Z",
        },
        {
          pageToken: undefined,
          syncToken: "commitments-sync-2",
          timeMin: undefined,
        },
        {
          pageToken: undefined,
          syncToken: "routine-sync-2",
          timeMin: undefined,
        },
      ],
    );
  });

  it("turns items omitted by expired-token recovery into tombstones", async (t) => {
    const fixture = await setupFixture(t);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);
    await writeFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      `${JSON.stringify({
        schemaVersion: 1,
        proposals: [
          {
            id: "dependent",
            status: "ready",
            liveVersions: [{ calendarRole: "Academic", eventId: "class" }],
          },
        ],
      })}\n`,
    );
    const provider = await readProvider(fixture);
    provider.expiredSyncTokens = ["academic-sync-1"];
    provider.events = {
      ...fixture.events,
      "academic-id": fixture.events["academic-id"]?.slice(1) ?? [],
    };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, provider);

    const result = await runCalendarRefresh(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const academic = await readMirror(fixture, "academic");
    assert.ok(
      academic.tombstones.some(
        ({ event }) => (event as { id: string }).id === "class",
      ),
    );
    const proposals = JSON.parse(
      await readFile(
        join(fixture.calendarRoot, "pending-proposals.json"),
        "utf8",
      ),
    );
    assert.equal(proposals.proposals[0].status, "stale");
    assert.equal(proposals.proposals[0].staleReason, "live-item-deleted");
  });

  it("does not advance a deletion token until dependent Proposal staleness is durable", async (t) => {
    const fixture = await setupFixture(t);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);
    const lastGoodAcademic = await readMirror(fixture, "academic");
    await writeFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      "invalid private Proposal state\n",
    );
    const provider = await readProvider(fixture);
    provider.incrementalEvents = {
      "academic-id": {
        "academic-sync-1": [{ id: "class", status: "cancelled" }],
      },
      "commitments-id": { "commitments-sync-1": [] },
      "routine-id": { "routine-sync-1": [] },
    };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, provider);

    const failed = await runCalendarRefresh(fixture, "--json");

    assert.equal(failed.exitCode, 2, JSON.stringify(failed));
    assert.equal(JSON.parse(failed.stdout).outcome, "operational-failure");
    const unchangedAcademic = await readMirror(fixture, "academic");
    assert.equal(unchangedAcademic.syncToken, "academic-sync-1");
    assert.deepEqual(unchangedAcademic.items, lastGoodAcademic.items);

    await writeFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      `${JSON.stringify({
        schemaVersion: 1,
        proposals: [
          {
            id: "dependent",
            status: "ready",
            liveVersions: [{ calendarRole: "Academic", eventId: "class" }],
          },
        ],
      })}\n`,
    );
    const recovered = await runCalendarRefresh(fixture, "--json");
    assert.equal(recovered.exitCode, 0, JSON.stringify(recovered));
    const proposals = JSON.parse(
      await readFile(
        join(fixture.calendarRoot, "pending-proposals.json"),
        "utf8",
      ),
    );
    assert.equal(proposals.proposals[0].status, "stale");
  });

  it("does not publish a partial page and names stale last-good state in human output", async (t) => {
    const fixture = await setupFixture(t);
    assert.equal((await runCalendarRefresh(fixture, "--json")).exitCode, 0);
    const lastGoodAcademic = await readMirror(fixture, "academic");
    const provider = await readProvider(fixture);
    provider.incrementalEvents = {
      "academic-id": {
        "academic-sync-1": [
          { id: "change-1" },
          { id: "change-2" },
          { id: "change-3" },
        ],
      },
      "commitments-id": { "commitments-sync-1": [] },
      "routine-id": { "routine-sync-1": [] },
    };
    provider.eventPageSizes = { "academic-id": 1 };
    provider.eventPageFailures = { "academic-id": ["1"] };
    provider.nextSyncTokens = {
      "academic-id": "academic-sync-2",
      "commitments-id": "commitments-sync-2",
      "routine-id": "routine-sync-2",
    };
    await writeProvider(fixture, provider);

    const result = await runCalendarRefresh(fixture);

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    assert.match(result.stdout, /^Calendar refresh: partially-refreshed$/mu);
    assert.match(
      result.stdout,
      new RegExp(
        `^Academic: 3 items, 1 recurring master, 0 exceptions, 1 invited; stale; last successful Refresh ${lastGoodAcademic.lastSuccessfulRefresh}$`,
        "mu",
      ),
    );
    const academic = await readMirror(fixture, "academic");
    assert.equal(academic.freshness, "stale");
    assert.equal(academic.syncToken, "academic-sync-1");
    assert.deepEqual(academic.items, lastGoodAcademic.items);
    assert.deepEqual(
      (await readProvider(fixture)).requests
        .filter(({ url }) => url.includes("academic-id"))
        .slice(-2)
        .map(({ params }) => ({
          pageToken: params.pageToken,
          syncToken: params.syncToken,
        })),
      [
        { pageToken: undefined, syncToken: "academic-sync-1" },
        { pageToken: "1", syncToken: "academic-sync-1" },
      ],
    );
  });
});
