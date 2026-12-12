import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { UserRefreshClient } from "google-auth-library";

import { createGoogleCalendarSetupReader } from "../../src/calendar/google-calendar-client.js";
import { createGoogleTaskListReader } from "../../src/tasks/google-tasks-client.js";

test("Calendar and Tasks load only their selected user credential without diagnostics", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "user-auth-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls: Array<string | undefined> = [];
  const warnings = t.mock.method(console, "warn", () => {});
  t.mock.method(
    UserRefreshClient.prototype,
    "request",
    async function (this: UserRefreshClient) {
      calls.push(this.quotaProjectId);
      return { data: { items: [] } };
    },
  );
  const file = join(root, "user.json");
  for (const name of ["calendar", "tasks"]) {
    await writeFile(
      file,
      JSON.stringify({
        type: "authorized_user",
        client_id: "local",
        client_secret: "fixture",
        refresh_token: "fixture",
        quota_project_id: name,
      }),
    );
    if (name === "calendar")
      await createGoogleCalendarSetupReader(file).listCalendars();
    else await createGoogleTaskListReader(file).listTaskLists();
  }
  assert.deepEqual(calls, ["calendar", "tasks"]);
  assert.equal(warnings.mock.callCount(), 0);
  for (const bytes of [
    '{"private": "do-not-echo"',
    '{"type":"service_account"}',
    '{"type":"authorized_user"}',
  ]) {
    await writeFile(file, bytes);
    await assert.rejects(createGoogleTaskListReader(file).listTaskLists(), {
      message: "Cannot load the configured Google user credential.",
    });
  }
  await rm(file);
  await assert.rejects(createGoogleCalendarSetupReader(file).listCalendars(), {
    message: "Cannot load the configured Google user credential.",
  });
  assert.deepEqual(calls, ["calendar", "tasks"]);
});
