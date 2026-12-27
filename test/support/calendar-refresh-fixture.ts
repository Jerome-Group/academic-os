import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

import { runCliWithEnvironment } from "./run-cli.js";

const fakeCalendarPreload = new URL(
  "./fake-calendar-preload.js",
  import.meta.url,
).href;

interface CalendarFixture {
  calendarRoot: string;
  configPath: string;
  events: Record<string, unknown[]>;
  mirrorsRoot: string;
  providerPath: string;
  readCredential: string;
}

export async function setupFixture(t: TestContext): Promise<CalendarFixture> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-calendar-refresh-"));
  t.after(() => rm(root, { recursive: true }));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const calendarRoot = join(stateRoot, "calendar");
  const mirrorsRoot = join(calendarRoot, "mirrors");
  await Promise.all([
    mkdir(driveMount),
    mkdir(mirrorsRoot, { recursive: true }),
  ]);
  const configPath = join(root, "academic-os.config.json");
  const readCredential = join(root, "calendar-read.credentials.json");
  await writeFile(
    configPath,
    `${JSON.stringify({
      driveMount,
      stateRoot,
      calendar: {
        managementHorizon: "2026-08-01T08:00:00+08:00",
        credentials: {
          scheduledRead: readCredential,
          interactiveWrite: join(root, "calendar-write.credentials.json"),
        },
      },
    })}\n`,
  );
  await writeFile(
    join(calendarRoot, "owned-calendars.json"),
    `${JSON.stringify({
      schemaVersion: 1,
      defaultTimezone: "Asia/Singapore",
      managementHorizon: "2026-08-01T00:00:00.000Z",
      ownedCalendarIds: {
        Academic: "academic-id",
        Commitments: "commitments-id",
        Routine: "routine-id",
      },
    })}\n`,
  );
  const events: Record<string, unknown[]> = {
    "academic-id": [
      {
        id: "class",
        summary: "Algebra class",
        start: { dateTime: "2026-08-03T09:00:00+08:00" },
        end: { dateTime: "2026-08-03T10:00:00+08:00" },
        organizer: { email: "owner@example.test", self: true },
      },
      {
        id: "invitation",
        summary: "External meeting",
        start: { dateTime: "2026-08-04T09:00:00+08:00" },
        end: { dateTime: "2026-08-04T10:00:00+08:00" },
        organizer: { email: "host@example.test", self: false },
        attendees: [{ email: "owner@example.test", self: true }],
      },
      {
        id: "routine-on-primary",
        summary: "Sleep",
        start: { dateTime: "2026-08-01T23:00:00+08:00" },
        end: { dateTime: "2026-08-02T07:00:00+08:00" },
        transparency: "transparent",
        recurrence: ["RRULE:FREQ=DAILY"],
        organizer: { email: "owner@example.test", self: true },
      },
      {
        id: "routine-exception",
        status: "cancelled",
        recurringEventId: "routine-on-primary",
        originalStartTime: { dateTime: "2026-08-05T23:00:00+08:00" },
        start: { dateTime: "2026-08-06T00:00:00+08:00" },
        end: { dateTime: "2026-08-06T08:00:00+08:00" },
        organizer: { email: "owner@example.test", self: true },
      },
    ],
    "commitments-id": [
      {
        id: "appointment",
        summary: "Appointment",
        start: { dateTime: "2026-08-07T10:00:00+08:00" },
        end: { dateTime: "2026-08-07T11:00:00+08:00" },
        organizer: { email: "owner@example.test", self: true },
      },
    ],
    "routine-id": [
      {
        id: "exercise",
        summary: "Exercise",
        start: { dateTime: "2026-08-02T08:00:00+08:00" },
        end: { dateTime: "2026-08-02T09:00:00+08:00" },
        transparency: "transparent",
        recurrence: ["RRULE:FREQ=WEEKLY"],
        organizer: { email: "owner@example.test", self: true },
      },
    ],
  };
  const providerPath = join(root, "provider.json");
  await writeFile(
    providerPath,
    `${JSON.stringify({
      calendars: [],
      events,
      eventPageSizes: { "academic-id": 2 },
      nextSyncTokens: {
        "academic-id": "academic-sync-1",
        "commitments-id": "commitments-sync-1",
        "routine-id": "routine-sync-1",
      },
    })}\n`,
  );
  return {
    calendarRoot,
    configPath,
    events,
    mirrorsRoot,
    providerPath,
    readCredential,
  };
}

export async function runCalendarRefresh(
  fixture: CalendarFixture,
  ...arguments_: string[]
) {
  return await runCliWithEnvironment(
    {
      ACADEMIC_OS_FAKE_CALENDAR_STATE: fixture.providerPath,
      NODE_OPTIONS: `--import=${fakeCalendarPreload}`,
    },
    "calendar",
    "refresh",
    "--config",
    fixture.configPath,
    ...arguments_,
  );
}

export async function readMirror(
  fixture: CalendarFixture,
  role: "academic" | "commitments" | "routine",
): Promise<
  Record<string, unknown> & {
    items: Array<Record<string, unknown>>;
    tombstones: Array<Record<string, unknown>>;
  }
> {
  return JSON.parse(
    await readFile(join(fixture.mirrorsRoot, `${role}.json`), "utf8"),
  );
}

export async function readProvider(fixture: CalendarFixture): Promise<{
  eventReadFailures?: string[];
  eventPageFailures?: Record<string, string[]>;
  eventPageSizes?: Record<string, number>;
  expiredSyncTokens?: string[];
  events?: Record<string, unknown[]>;
  incrementalEvents?: Record<string, Record<string, unknown[]>>;
  nextSyncTokens?: Record<string, string>;
  requests: Array<{
    credential: string;
    method: string;
    params: {
      pageToken?: string;
      showDeleted: boolean;
      singleEvents: boolean;
      syncToken?: string;
      timeMin?: string;
      timeMax?: string;
    };
    scopes: string[];
    url: string;
  }>;
}> {
  return JSON.parse(await readFile(fixture.providerPath, "utf8"));
}

export async function writeProvider(
  fixture: CalendarFixture,
  provider: Awaited<ReturnType<typeof readProvider>>,
): Promise<void> {
  await writeFile(fixture.providerPath, `${JSON.stringify(provider)}\n`);
}
