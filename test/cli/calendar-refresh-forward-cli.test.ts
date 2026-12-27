import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";

import {
  readMirror,
  readProvider,
  runCalendarRefresh,
  setupFixture,
} from "../support/calendar-refresh-fixture.js";

it("mirrors the complete forward Live calendar without provider mutation", async (t) => {
  const fixture = await setupFixture(t);
  const pendingProposal =
    '{"schemaVersion":1,"proposals":[{"id":"pending"}]}\n';
  await writeFile(
    join(fixture.calendarRoot, "pending-proposals.json"),
    pendingProposal,
  );

  const jsonResult = await runCalendarRefresh(fixture, "--json");
  const humanResult = await runCalendarRefresh(fixture);

  assert.equal(jsonResult.exitCode, 0, JSON.stringify(jsonResult));
  const report = JSON.parse(jsonResult.stdout);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.command, "calendar refresh");
  assert.equal(report.outcome, "refreshed");
  assert.equal(report.managementHorizon, "2026-08-01T00:00:00.000Z");
  assert.deepEqual(
    report.calendars.map(
      ({ role, freshness, counts }: Record<string, unknown>) => ({
        role,
        freshness,
        counts,
      }),
    ),
    [
      {
        role: "Academic",
        freshness: "fresh",
        counts: {
          items: 3,
          recurringMasters: 1,
          exceptions: 0,
          invited: 1,
        },
      },
      {
        role: "Commitments",
        freshness: "fresh",
        counts: {
          items: 1,
          recurringMasters: 0,
          exceptions: 0,
          invited: 0,
        },
      },
      {
        role: "Routine",
        freshness: "fresh",
        counts: {
          items: 1,
          recurringMasters: 1,
          exceptions: 0,
          invited: 0,
        },
      },
    ],
  );
  assert.ok(
    report.calendars.every(
      ({ lastSuccessfulRefresh }: { lastSuccessfulRefresh: string }) =>
        !Number.isNaN(Date.parse(lastSuccessfulRefresh)),
    ),
  );
  assert.deepEqual(report.placementSuggestions, [
    {
      eventId: "routine-on-primary",
      summary: "Sleep",
      actualRole: "Academic",
      suggestedRole: "Routine",
      reason: "transparent-recurring",
    },
  ]);

  assert.equal(humanResult.exitCode, 0, JSON.stringify(humanResult));
  assert.match(humanResult.stdout, /^Calendar refresh: refreshed$/mu);
  assert.match(
    humanResult.stdout,
    /^Academic: 3 items, 1 recurring master, 0 exceptions, 1 invited; fresh; last successful Refresh .+$/mu,
  );
  assert.match(
    humanResult.stdout,
    /^Commitments: 1 item, 0 recurring masters, 0 exceptions, 0 invited; fresh; last successful Refresh .+$/mu,
  );
  assert.match(
    humanResult.stdout,
    /^Routine: 1 item, 1 recurring master, 0 exceptions, 0 invited; fresh; last successful Refresh .+$/mu,
  );
  assert.match(humanResult.stdout, /^Placement suggestions: 1$/mu);
  assert.match(
    humanResult.stdout,
    /^routine-on-primary "Sleep": Academic -> Routine \(transparent recurring\)$/mu,
  );

  const academicMirror = await readMirror(fixture, "academic");
  assert.equal(academicMirror.role, "Academic");
  assert.equal(academicMirror.managementHorizon, "2026-08-01T00:00:00.000Z");
  assert.deepEqual(
    academicMirror.items.map(
      ({ actualCalendarRole, access, event }: Record<string, unknown>) => ({
        actualCalendarRole,
        access,
        id: (event as { id: string }).id,
      }),
    ),
    [
      {
        actualCalendarRole: "Academic",
        access: "owned",
        id: "class",
      },
      {
        actualCalendarRole: "Academic",
        access: "invited-read-only",
        id: "invitation",
      },
      {
        actualCalendarRole: "Academic",
        access: "owned",
        id: "routine-on-primary",
      },
    ],
  );
  assert.deepEqual(
    (academicMirror.items[2] as { event: unknown }).event,
    fixture.events["academic-id"]?.[2],
  );
  assert.equal(academicMirror.tombstones.length, 1);
  assert.ok(
    !Number.isNaN(Date.parse(String(academicMirror.tombstones[0]?.deletedAt))),
  );
  assert.deepEqual(
    academicMirror.tombstones[0]?.event,
    fixture.events["academic-id"]?.[3],
  );
  assert.equal(
    await readFile(
      join(fixture.calendarRoot, "pending-proposals.json"),
      "utf8",
    ),
    pendingProposal,
  );

  const provider = await readProvider(fixture);
  assert.equal(provider.requests.length, 7);
  assert.ok(
    provider.requests.every(
      ({ credential, method, scopes, params }) =>
        credential === fixture.readCredential &&
        method === "GET" &&
        scopes.length === 1 &&
        scopes[0] ===
          "https://www.googleapis.com/auth/calendar.events.readonly" &&
        params?.singleEvents === false &&
        params?.showDeleted === true &&
        !("timeMax" in params),
    ),
  );
  assert.deepEqual(
    provider.requests
      .filter(({ url }) => url.includes("academic-id"))
      .map(({ params }) => params.pageToken),
    [undefined, "2", undefined],
  );
  assert.deepEqual(
    provider.requests
      .filter(({ params }) => params.syncToken === undefined)
      .map(({ params }) => params.timeMin),
    [
      "2026-08-01T00:00:00.000Z",
      "2026-08-01T00:00:00.000Z",
      "2026-08-01T00:00:00.000Z",
      "2026-08-01T00:00:00.000Z",
    ],
  );
  assert.deepEqual(
    provider.requests
      .filter(({ params }) => params.syncToken !== undefined)
      .map(({ params }) => params.syncToken),
    ["academic-sync-1", "commitments-sync-1", "routine-sync-1"],
  );
});
