# Operator guide

Run `bin/academic-os capabilities index --json` for the commands in this checkout. Before use,
build and install locally as described in [machine setup](machine-setup.md#local-cli-installation).
Use the [external-storage policy](agents/operational-storage.md) for jobs on a designated volume.

## Configure

Supply the four current JSON files in each Module. See the
[folder contract](module-folder-contract.md). Validate an existing configuration
against the selected release before switching jobs.

Copy [the example](../academic-os.config.example.json) to an owner-only private config. Set
the Drive mount, cohort and Research mappings, and an existing private `stateRoot` outside Drive
and Git. Set `seedTarget` for Module seed. Drive API audits use exact IDs under
`driveApi.moduleFolderIds` or `driveApi.researchProjectFolderIds` and metadata-read-only access.

```sh
academic-os config validate --config "$config" --json
```

Examples use `config` for the absolute private config path. Keep OAuth clients and credentials
outside the checkout. Give scheduled Calendar reads `calendar.calendarlist.readonly` and
`calendar.events.readonly`; authorize Calendar setup and Promotion separately with
`calendar.calendars` and `calendar.events`. Set the Calendar `managementHorizon`.
Enable the Google Tasks API and use separate scheduled-read and interactive-write credentials:

```sh
node scripts/authorize-google-credentials.mjs --surface tasks --role read \
  --client "$private/tasks-read-client.json" \
  --scopes https://www.googleapis.com/auth/tasks.readonly \
  --output "$private/tasks-read.credentials.json"
node scripts/authorize-google-credentials.mjs --surface tasks --role write \
  --client "$private/tasks-write-client.json" \
  --scopes https://www.googleapis.com/auth/tasks \
  --output "$private/tasks-write.credentials.json"
```

The Tasks write scope covers the account's lists. Keep it out of scheduled readers.
`scripts/setup-calendar-local.sh` can run the Calendar consent, setup preview and authorized apply
from an installed checkout.

## Module and Research records

```sh
academic-os module inspect --root "$module_root" --json
academic-os audit --config "$config" --json
academic-os audit --config "$config" --research-project example-project --json
```

Inspect validates the four Module JSON controls and reports their paths, digests and Source Map unit
order. Use `module inspect --personal --root <module-root> --json` for an explicitly
selected personal folder. Audit reads the active cohort, or an explicit Module (`--semester` and `--module`) or
Research project. Mounted inventory is the default. Use `--inventory drive-api` with one exact
configured folder ID. Drive API audits read governing controls from the corresponding mount and
require those controls to be materialized. Resolve incomplete inventory before interpreting absence.
Audit writes private observations beneath `stateRoot/observations/`. Drift compares only complete
inventories with the same source and target.

### Seed

Preview an approved Module or Research seed:

```sh
academic-os seed --config "$config" --profile "$profile" --definition "$definition" --json
academic-os seed --config "$config" --research-project example-project \
  --profile "$research_profile" --definition "$research_definition" --json
```

Use JSON Definition inputs for current Modules and Research projects. Review and approve the
complete preview before adding `--apply`. A conflict blocks creation. On interruption, retain the
journal and original inputs. Preview again and resume with `--apply --resume` only when the result
is `safely-resumable` and the recorded target still matches.

Resume needs a version 2 journal with the original directory identities. Keep any earlier
journal with its release. Verify completed work by auditing the current folder.

Research seed accepts a private `--initial-files-manifest`. Keep each source at its manifest
relative path with its exact SHA-256. Review the destination list and preserve the input files
for resume. [Research-project contract](research-project-folder-contract.md#seeding-a-research-project)

### Pinned refresh

```sh
academic-os pinned refresh --config "$config" --json
academic-os pinned refresh --config "$config" --research-project example-project --json
```

Module refresh accepts `--semester` and `--document`. Preview from the intended release checkout.
Before applying, retain useful local instructions in the Profile or the local preferences overlay.
Review exact changes and add `--apply` only for the approved scope. Inactive Research projects
permit preview only. Apply requires a C compiler and a mounted filesystem with native
exclusive rename and exchange. A replacement keeps a verified original-byte backup and
moves the displaced file itself to a private per-run directory. Edits through an already-open
file descriptor can still appear in that displaced file. Keep both copies and the private journal
until the editors are closed and the mounted and synchronized copies have been read back.

For replacements, recovery defaults to the configured state root when it shares the target
filesystem. If state lives on a different filesystem, add `--recovery-root "$private_recovery"`
to the approved apply. Use an existing user-owned directory with no group or world access, on
the target filesystem and outside Drive and the repository. The journal records the precise
`retained` path alongside the sibling `capture`, `recoveryMarker` and original backup.

For a retained marker, use its content (the capture basename) and the exact marker path to
identify one journal intent. For an empty, unreadable or unmatched marker, hold the refresh.
Confirm that no publisher is active and inspect candidate journal intents and both capture
locations. A marker can be created before any capture is staged. If the destination, candidate
captures and verified backups do not establish what happened, keep the marker for recovery.
A reused marker path alone cannot identify a run. Compare the destination and both capture
locations with the intent digests. Preserve and reconcile competing edits before clearing a
hold or retrying.

A cleanup warning after verified publication counts that rewrite and stops the remaining run.
The marker was removed from the current directory view. Recheck that view, the destination
and the journal's private retained path before retrying. Run apply on one host at a time and
independently read the synchronized copies where they are used.
[Mounted-write checks](agents/safe-drive-testing.md#prove-a-mounted-write-before-it-happens)

## Learning and imports

```sh
academic-os imports preflight --config "$config" --json
academic-os imports status --config "$config" --json
academic-os imports file --config "$config" --preview --json
academic-os imports file --config "$config" --json
academic-os offering readiness --config "$config" --json
academic-os learning materials --config "$config" --json
academic-os learning exercise --root "$module_root" --target "$block" --json
```

[Bind the private library](import-status-contract.md#configure) before filing.
Run `ntulearn pull KEY` to collect one course and produce transcripts. Use
`ntulearn pull all` for all accessible sites. In Academic OS, `imports preflight`
checks course IDs and routes. `imports status` reads saved evidence.
`imports file` organizes saved material, lessons and course pages. Use
`--site KEY` for one site. Review the reported gaps and repeat the same
command to resume. Open `NTULearn.html` from the mounted
Module for local links. For split offerings, also open `NTULearn Tutorial.html`.

Learning materials reports observed, missing and unavailable references. Exercise selection returns
the exact scope and source hashes. Record coverage only after teaching.

## Calendar setup

```sh
academic-os calendar setup --config "$config" --json
```

Setup adopts the primary calendar as Academic and reuses exact Commitments and Routine names.
Review the preview before adding `--apply` to create missing secondary calendars and retain all
three IDs. Owned calendars hold planned events. Selected Observed calendars supply availability.
A milestone denotes a fixed deadline or provisional date. A Task do-date is a day to work.

## Calendar refresh

```sh
academic-os calendar refresh --config "$config" --json
```

Refresh uses scheduled-read credentials and retains compact recurring data and invitation context.
Check each calendar's status after failure because other calendars may have advanced. A changed
binding requires a complete read. A failed pull retains the last good mirror as stale. Fix access
and refresh before Promotion.

### Install periodic local state refresh (macOS)

From the built checkout, preview then install one 10-minute job for Calendar
and Tasks. Use a cohort configuration with both services. The Task pull
selects the active semester and active Research projects.

```sh
node scripts/install-state-refresh-launchd.mjs --config "$config" --dry-run
node scripts/install-state-refresh-launchd.mjs --config "$config"
launchctl print "gui/$(id -u)/com.jerome-group.academic-os.state-refresh"
launchctl kickstart "gui/$(id -u)/com.jerome-group.academic-os.state-refresh"
```

Pass `--storage-policy "$policy"` to preview and install with the external
storage wrapper. Both pulls run independently with two-minute timeouts.
Read each exit code and last successful pull in
`stateRoot/state-refresh/status.json` and investigate failures with the direct commands.
Keep journals, originals and interrupted lock evidence before retrying. A refresh
skips a lock only when the PID and process start time match. A changed, unreadable
or legacy PID-only lock requires inspection before exact-lock removal.
For uninstall use the same installer with `--remove`. Verify the new job and back up any prior descriptor before removing a
redundant schedule.

## Calendar propose

Refresh, then prepare a private Proposal using current availability.

```sh
academic-os calendar propose --config "$config" --input "$proposal_input" --json
```

A create input names `schemaVersion: 1`, a source and an item. For example:

```json
{
  "schemaVersion": 1,
  "source": { "kind": "instruction", "reference": "private-request-1" },
  "item": {
    "kind": "fixed-event",
    "calendarRole": "Academic",
    "summary": "Topology seminar",
    "start": { "dateTime": "2026-08-20T10:00:00+08:00" },
    "end": { "dateTime": "2026-08-20T11:00:00+08:00" }
  }
}
```

Use `routine-event` for Routine, and `timed-milestone` with `at` or `all-day-milestone` with
`date` for transparent markers. Blocking fixed overlaps prevent a ready Proposal. Routine overlaps
warn. Use exact provider identities when revising or cancelling existing items and series.

A Research-project milestone is singular, private, transparent and on Academic. Mark confirmed
deadlines with authenticated evidence. For an unconfirmed window, say `Provisional` in the summary
and description, cite the source and link the verifying Task. Promote the reviewed marker or
deadline only for that exact evidence.

The `academic-timetable` input currently supports the NTU `AY2026-27-S1` term. Review expanded
classes and exams, no-class dates, locations and conflicts before promoting any bulk Proposal.

## Calendar promote

```sh
academic-os calendar promote "$proposal_id" --config "$config" --json
```

Every ready preview has a fresh approval ID. Approve the ID from the review you inspected.
Promote refreshes, rechecks availability and provider versions, and
verifies the approved effects against the provider and the refreshed Owned mirror. Setup apply,
Refresh, Propose and Promote take turns using the same workspace. If another Calendar command
currently owns it, retry after that command finishes.

Promotion retains the admitted plan before a provider write. On interruption, retry the same
Proposal ID to reconcile the exact accepted effects. A different preview can be saved while
the admitted Proposal remains available for recovery. Read the reason and step counts on a
blocked or stale result. Reconcile ambiguous effects before approving changes to those events.

If the provider definitively rejects the first write and a fresh read still matches
the exact original state, run Propose again with the same input. This retains the
earlier admission, retires its ID, and returns a replacement ID to review before
promotion. Retrying after an indeterminate first write requires an exact accepted
effect or manual reconciliation. If the intent already has a receipt, retry the retained
Proposal ID, including after previewing other work. For an older receipt whose
review is missing, reconcile the receipt and provider state.

### Availability and recovery limits

Busy recurrence supports one DAILY or WEEKLY rule with finite COUNT or inclusive UNTIL.
Use exact offset instants. Recurrence and busy all-day conversion support UTC and
Asia/Singapore, with Singapore dates from 1982-01-01 onward. Unsupported rules, ownership loss, incomplete inventory and exhausted bounds
refuse occupancy changes. Required Owned calendars must be current owner-access calendars for each
new effect. Sparse cancellations and exception mapping may require complete inventories beyond the
mirror horizon. Calendar writes have no provider transaction spanning availability and mutation.

Recovery verifies the original state or exact accepted prefix and reassesses each remaining effect.
Keep accepted effects intact. Ask for reconciliation when exact outcome or cancellation identity
cannot be established. Entire-series cancellation checks the refreshed mirror and
the complete live inventory for surviving members. Retrying a completed schema-v2
series cancellation with no saved inventory uses provider reads to reconcile the
exact Owned master, tombstone and series absence. Historical unrecorded Proposals
without the required inventory need a fresh preview.

## Tasks provision and refresh

A changed register requires `cc` on macOS or Linux and a filesystem supporting
atomic file exchange. A failed verification can leave a hidden capture beside
the register. [Reconcile the interrupted write](task-recovery.md#interrupted-register-write)
before retrying. Unchanged registers need no compiler, backup or publication.

```sh
academic-os tasks provision --config "$config" --semester Y2S1 --module MH2100 --json
academic-os tasks provision --config "$config" --research-project example-project --json
academic-os tasks refresh --config "$config" --json
```

Provision previews adoption of an exact-title list or creation. Apply binds its verified list ID
to the existing register and preserves rows. Resolve duplicate titles or missing bound lists
before applying. A bound ID remains the identity after retitle. Concurrent applies sharing
the private state root cannot send competing creates for one target or title. A retry binds
a recorded creation ID once the configured reader sees it, even after a retitle.
For a lost response with no recorded ID, use the original target and
`--apply --recover-list-id <id> --owner-evidence <reference>` only after the owner verifies
that exact ID against independent evidence of the original create. The configured reader must
see the ID. New create intents retain the pre-send list IDs and reject any of those IDs during
recovery. Leave the intent unresolved when the owner cannot establish the identity.

Refresh pulls active Module and Research lists with scheduled-read credentials. Scope it with
`--semester` and `--module`, or `--research-project`. It preserves local provenance and
unpublished rows. A failed target retains its last good mirror. Fix access and refresh before
changing live work. Inspect the private backups and intent before retrying an interrupted write.

## Finish a study session

Ask to “finish”, invoke [`/finish`](../skills/finish/), or ask to wrap up. The agent follows the
selected Module or Research procedure, checks durable work, and records the exact covered scope.
Resume pending work on the same session, activity, and Task ID. The record and receipt preserve
scope, evidence grade, and the next step. Use `recordCursor` in inspect for the exact
Module area and work, or Research area, meeting and unit.

For Final Review, follow the Module procedure's [Past finals](../seed-templates/docs/20%20Teaching%20Procedure.template.md#past-finals).
Use `tasks_final_study` with `action: inspect` and `request: review <exact questions path>`.
Finish as `final-review`, then re-inspect for the same completed Task ID and `entry.reviewed`.

## Tasks operations

Use the Finish plan action to schedule academic work. Inspect the exact target first, then
bind the returned Definition digest, stable session and activity IDs, and the selected Task
list and occurrence or Task ID. Supply the intended calendar day and any agreed effort in
the plan, then complete the native clock workflow. Resume pending work with the original IDs.

```sh
academic-os finish --schema --action plan
academic-os finish --config "$config" --request "$finish_request" --json
```

For Operations MCP, pass one UTF-8 JSON object as the string `request_json`.

```json
{"request_json":"{\"action\":\"inspect\",\"target\":{\"semester\":\"Y2S1\",\"module\":\"MH2100\"}}"}
```

For Research, use the target `{"researchProject":"example-project"}`. The Finish skill
guides inspection, scheduling and closure. Both surfaces report partial progress.
Check `outcome` and the issue before claiming the Task or record is settled.
For a known Task ID, add `taskId` to the inspect request and leave `taskOffset`
at zero. Finish still reports full-register freshness and pending receipts.
After an interrupted direct Task operation, inspect the same target for
`pendingTaskOperations`. Follow `nextTaskOperationOffset` with
`taskOperationOffset` when present. Resume with the listed `sessionId` and
`activityId` to reconcile the original timing and provider effect. For an
unknown create, supply the listed `planDigest` as `reconcileCreate.digest` with
the Owner-confirmed `taskId` and `ownerRef`. The resulting receipt still
requires native readback.

For individual Task changes outside a Finish activity, read the live register in MCP and
use its direct create/change/complete tools. Pass a known `task_id` to
`tasks_read_register` or `research_tasks_read_register` for an exact row.
Both tools refresh the entire register and report its full counts. Treat an
empty result as absence from the register only on a fresh read. Verify the
exact Task ID, provider result, and register freshness. Use the Owner's direct request or standing closeout instruction with verified completion
of the exact work. An attempt or assistant claim alone cannot establish completion. Initial scheduling, rescheduling,
duration changes, and matching actual work require [native Chrome computer use](../skills/finish/references/native-task-clock.md)
on the originating machine first. Fall back to the Mac mini only when that
editor is unavailable. Keep the same receipt across machines. Reopen the exact
Task and verify both start and end, including for
completed Tasks. Preserve manual edits and completion status. Keep timing pending when the editor
cannot verify it. API dates, notes, local time records, and separate Calendar events do not attest a
Task's saved start or end.

Use `tasks apply-plan` or `tasks_apply_plan` for immutable retries. Exact plans accept
date-only do-dates, notes, and named local provenance. Supply planned effort or evidenced actual
work with MCP `timing_json` or CLI `--timing <private-json-path>`. A scheduled change stays
pending until the native placement is witnessed. Preserve the observed duration on a date-only
move. For a pending response, retain the exact Task ID and Finish coordinates. Resume the same
operation after sign-in or editor access returns, and reopen the Task for current clock readback.
Use the fresh register's `listId` and `providerSnapshot` as the plan's list and expected snapshot.
New Module completions use the direct `tasks_complete` call for the verified scope.
Use an exact target and occurrence for a terminal Owner decision. Dismissal prevents regeneration
of the bound occurrence.

```sh
academic-os tasks status --config "$config" --json
academic-os tasks apply-plan --config "$config" --plan "$task_plan" --json
academic-os tasks record-lifecycle --config "$config" --decision "$owner_decision" --json
```

Keep the original plan and operation ID for recovery. A known identity is checked
by exact provider ID, then against the full list and the published register. An
unknown creation outcome retains its source reservation. Reconcile the original
operation before sending another. [Task recovery](task-recovery.md)

## Operations server

Build the chosen checkout and install the per-user resident service from there:

```sh
node scripts/install-operations-server-launchd.mjs --config "$config" --dry-run
node scripts/install-operations-server-launchd.mjs --config "$config"
launchctl print "gui/$(id -u)/com.jerome-group.academic-os.operations-server"
launchctl kickstart -k "gui/$(id -u)/com.jerome-group.academic-os.operations-server"
```

The MCP endpoint is Tailnet HTTP on port `8765` at `/mcp`. Treat Tailnet reachability as server
access. The service starts at login and stays resident while loaded. Reload after a reviewed
rollout. From a second Tailnet machine check the served tool list, then refresh the client catalog:

```sh
curl -fsS -X POST "http://${mini_magicdns}:8765/mcp" \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Verify writes only under explicit scope and read back the exact task ID. Remove the job with the
installer's `--remove`. [Client setup](machine-setup.md#the-second-machine-checklist)

## Textbooks catch-up

```sh
academic-os textbooks catch-up --config "$config" --json
academic-os textbooks reconcile --config "$config" --run "$run_id" --json
```

With a configured `textbooks.shelfRoot`, catch-up previews valid additions to the Shelf index.
Review before `--apply`. Existing entries, order and comments remain. The apply path requires
a compiler and supported filesystem exchange and sync. Already indexed names can remain unread,
so confirm a book's checksum when cutting a chapter. For interruption, inspect the exact run
with `reconcile` and retain the journal and index captures. An unresolved result fences new apply.
Unversioned journals use their original listing rules, which filtered every ordinary Finder
icon file. Current runs filter only empty ordinary Finder icon files. A cleanup warning identifies
any retained private compiler directory for exact-path inspection.
The Owner resolves duplicates, invalid names or changes to existing entries.
[Textbook library contract](module-folder-contract.md#the-textbook-library)

## Local dashboard

Use an academic configuration. Run `academic-os dashboard serve --config "$config"`
and open [the dashboard](http://127.0.0.1:4767/). Use `--port 0` for an
available temporary port. The command prints the URL. Stop it with Ctrl-C.
For another computer, forward the same port over your existing SSH connection
with `ssh -N -L 127.0.0.1:4767:127.0.0.1:4767 <host>`. Open the numeric
loopback URL on that computer. Keep this view on a trusted single-user host.
Anyone with access to its loopback port can see the displayed course labels.

To run at login on macOS, stop any foreground copy. Preview and inspect
the job. Use the same storage policy as the other jobs on an external host.
Remove just this job to undo the install.

```sh
node scripts/install-dashboard-launchd.mjs --config "$config" --storage-policy "$policy" --dry-run
node scripts/install-dashboard-launchd.mjs --config "$config" --storage-policy "$policy"
node scripts/install-dashboard-launchd.mjs --remove
```

Refresh reads local records again. It cannot start a pull, contact a
provider, file content or change a Task. The same fields are available
at `/status.json` and through `academic-os dashboard status --config "$config" --json`.
Check the observation times before acting. All displayed times are in Singapore.

- Tasks reads the active Module registers. Earlier means a past planned workday.
  Open tasks without a do-date stay unscheduled. The last matching sync requires
  the current binding, list and register generation. Archive counts non-cancelled
  work by planned week, independent of completion time.
- Private HTTPS refreshes Overview and Stats every minute, Tasks and Filing every
  two minutes (30 seconds for queued changes), Usage and Schedule every five,
  Modules and Assessments every ten and Archive every thirty. Use Auto to pause.
  Hidden pages, changed filters, open editors and recent interactions defer refresh.
  Run now checks an active run every four seconds. Refresh reads local data only.
- Modules follows the active semester roster. Bars compare mapped lecture
  files, tutorial sources and past finals. Expand up to three recent placements.
  Task dates indicate planned work. Assessments takes explicit ISO dates from
  the Module Profile assessment table, including tentative and revised markers.
  Overview shows the next two, Assessments the next ten from today in Singapore.
  Expand a plan for undated components, weights and earlier dates.
- Overview links to six latest placements in the current filing board. Expand
  videos for the original title, purpose and part. Gallery counts come from local
  transcript reservations across active and past Modules. The six recent lessons
  use teaching dates because reservations do not record processing time.
  Filing shows five items per Module with queued work and holds first.
  Search includes collapsed results. Source-only pages and notices remain in
  register history outside this queue. Protected images accept guidance only.
  A model appears only when the retained ledger supports the attribution.
- The active roster uses scheduled IDs and bindings. The reader matches
  the producer's v1 daily and weekly summaries to their respective attempts,
  site identities and destinations. It follows the 05:00 daily and Saturday
  20:00 weekly windows. Empty or locked sites are waiting. Sign-in and lost
  access require action. An unknown result calls for a receipt check.
- The 06:00 launcher and the filing report are separate. A launcher failure
  can leave the previous filing report readable. After 07:00 a missing
  run with an older receipt is overdue. Processed counts sites, including
  those with no new files. Open a row for the last known success where
  recorded. Missing history stays blank or shows no record.
- Tasks, Calendar and registration become overdue after 20 minutes. Lecture
  checks match the registered source digest. An unmatched source can be
  waiting for a recording. The quarterly mirror and Module filing have
  separate receipts.
- Schedule checks the loaded macOS jobs against the Singapore timetable.
  Unverified means the dashboard could not confirm a matching job. The
  next interval is approximate. Registration can wake lecture checks
  independently of the Saturday import.
- Usage opens on 30 days. Select the past 24 hours for rolling hourly
  intervals, or 7, 30 or 90 Singapore calendar days including today.
  Choose a reader, metric or model. Select the model again to restore
  the comparison. The table shows active days, models or readers. Shares
  use the selected metric and only recorded measurements. Missing model
  labels and models outside the public pricing list share one unknown row.
  Earlier media uses its saved date. Each note check belongs to Notes only.
  Missing cache and reasoning splits stay separate from measured categories.
  Estimated cache savings compare each priced call with ordinary input
  pricing and require complete cache detail for all measured calls.
- Calendar periods and all-time totals cover the current Singapore day, Monday week, calendar month or
  all retained reader records. Each weekly ledger counts once, including
  a filing rollover interrupted between archival and replacement. Notes
  count within media. Filing, recording and note calls have no usage quota.
  Token totals exclude historical reservations. Cached and
  reasoning tokens are subsets. A dash indicates missing measurements.
- Estimates use the [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra)
  and [Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)
  Standard API price snapshot in `src/dashboard/pricing.ts`, with the
  long-context tier per call and 30-minute cache writes. Missing cache
  detail leaves input at its regular rate. Unknown models remain unpriced.
  The estimate excludes subscription usage, development runs and chat.
- Stats shows per-call averages with their sample sizes. Earlier lesson
  records cover successful reads by save time and supply no failure rate.
  Host metrics sample CPU, supported Apple GPU counters and active, wired
  and compressed memory only when you open or refresh Stats.

On rollover the filing reader retains a verified `filing-week-YYYY-MM-DD.json`
beside its working ledger. To include historical readings, the optional
`filing/prior-media.json` accepts the versioned receipt in
`src/dashboard/usage.ts`. Verify unique batch keys against the original
readings and set the exclusive cutoff before the first ledger call. The
view rejects overlap, duplicate keys and digest mismatches. Keep all
receipts private. Restore a damaged ledger from a verified backup.

### Manual delivery

Run now starts disabled. Anyone who can reach the approved dashboard
can request imports and trigger uncapped filing calls. Limit access
to your own devices first. Use a private configuration directory and
your own executables at `~/.local/bin/ntulearn` and `~/.local/bin/academic-os`.
NTULearn's manual filing command must point back to this configuration.

From the built release, check the preview against the intended sites.
Approve its digest locally. The command creates `dashboard-runs.json`
beside the resolved academic configuration with owner-only permissions.
Move that file out of the directory to disable new requests. Changes to
either configuration or launcher require a fresh preview and approval.

```sh
node scripts/approve-dashboard-runs.mjs --config "$config"
node scripts/approve-dashboard-runs.mjs --config "$config" --approve "$digest"
```

On the pinned HTTPS dashboard, choose **Run now → Start sign-in**. This
opens the installed NTULearn login command in Terminal on the Mini. Connect
with Jump Desktop, sign in through Chrome and press Enter in Terminal when
Courses appears. Retry a Module. Opening the window alone proves no access.
The button uses the same approval and single-use origin check as a pull.

To add daytime checks, keep the existing daily and weekly jobs loaded.
Preview and install the separate job from the same release.

```sh
node scripts/install-materials-refresh-launchd.mjs --config "$config" --storage-policy "$policy" --dry-run
node scripts/install-materials-refresh-launchd.mjs --config "$config" --storage-policy "$policy"
```

Every 30 minutes from 06:05 until midnight it checks the approved pair,
runs the material watchdog and compares verified edition IDs with the last
filing pass. A new edition or saved filename triggers the installed morning job for all available
targets after a one-hour cooldown. A manual pull bypasses that cooldown. Busy producers defer the check. Use `--remove` alone to remove the job.

Open **Filing** over approved private HTTPS. Filter by Module or status and
expand a file. Each row represents one source in the current collection.
The topic distinguishes pages with identical system filenames. Register
history covers up to 200 recent decisions across semesters.

Choose an approved destination, name a new Resources category in Title Case,
or supply a Module-prefixed filename with the original extension. An unplaced
attachment defaults to Resources / Unclassified. A folder-only change uses
the suggested Module filename when the original is unsuitable. Exact changes preserve the
role. Add an optional explanation or send guidance alone for the reader to
interpret. Keep sensitive information out of guidance. Protected material
and unsupported changes can require private review. Saving queues the current
edition for verified filing. A new request replaces the previous one.
Refresh after filing to check confirmation, conflicts or unavailable sources.

Overview shows this week's reader results and Stats shows all saved results.
Success counts complete filing and accepted media calls among those calls
and failures, including overruns. Pending and historical success-only imports
are excluded. Cost estimates cover priced calls only. Automatic context and
stopped messages count separately from missing chat content.

Open `/run`. A Module includes all its approved roles. Run all processes
the enabled sites in roster order. Each selected NTULearn pull includes
applicable recordings, manual filing, Profile updates and index refresh.
Academic OS checks the current attempt and destination, reopens new files
against their registers and reports the folder. The regular registration
pass handles new lecture notes. Calendar, Tasks and paper jobs keep their
own schedules.

Empty and locked sites leave other selections eligible. A busy producer
or a sign-in request holds the remaining sites. Check receipt means the
result could not be confirmed. Check the private manual and filing reports
before retrying. The page keeps the latest batch until the server restarts.
Refresh to renew a selection after ten minutes. Reloading never repeats it.

With both daily jobs installed, 04:50–06:05 Singapore time is reserved
for their handoff. A manual pull can replace a site receipt that morning
filing still needs. Scheduled runs and manual results stay separate.

### Private Tailscale access

The dashboard stays on loopback. Use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)
for private HTTPS. Check `tailscale serve status` and the tailnet access
rules first. Choose an unused port from 1024 to 65535. Allow only your
devices. Anyone with access can see course labels and use enabled run
controls. Keep Funnel off for this port.

With MagicDNS and HTTPS enabled, pin this machine's full name and port
beside the resolved academic configuration. This example uses `jq` and
port 8444. It leaves existing pins alone.

```sh
(
  set -eC
  umask 077
  name=$(tailscale status --json | jq -er '.Self.DNSName | rtrimstr(".") | select(length > 0)')
  origin="https://$name:8444"
  pin="$(dirname "$(realpath "$config")")/dashboard-https.origin"
  printf '%s\n' "$origin" > "$pin"
  tailscale serve --bg --https=8444 http://127.0.0.1:4767
  tailscale serve status
  printf '%s/\n' "$origin"
)
```

Open the printed URL on a second tailnet device. Check the certificate
and compare the dashboard with loopback. If an old TCP forward on port
4767 points to this dashboard, retire it with `tailscale serve --tcp=4767 off`.

The server checks the owner-only file on every HTTPS request. Move
`dashboard-https.origin` out of the directory to revoke that address.
Use `tailscale serve --https=8444 off` to remove just this route.
The local URL works without Tailscale.

## Past papers

Use a dedicated, empty 0700 directory on the verified external disk,
outside Drive, Git, state and conversation history. In a local or cohort
config set `papers.root` to that absolute directory and `papers.sourceRoot`
to the absolute archive directory. A local source uses the same inventory
reader as a remote one. For a remote APFS archive configure `papers.ssh`
with an existing SSH alias in `host`, the host's boot `hostUUID`, the
mount `sourceVolume`, its `volumeUUID`, the external physical disk
`mediaName` and the receiving `mirrorVolume` and `mirrorUUID`. Read those
values with `diskutil info`. Verify the host key before unattended use.
Use Python 3 on the source and Homebrew Poppler and Tesseract on the Mac
filing the papers.

```sh
academic-os papers refresh --config "$config" --json
academic-os papers refresh --config "$config" --apply --mirror-only --json
academic-os papers status --config "$config" --json
academic-os papers file --config "$config" --json
academic-os papers file --config "$config" --apply --json
node scripts/install-papers-launchd.mjs --config "$config" --storage-policy "$policy" --dry-run
```

Check the source count and compare every index row to its source and
`objects/<sha256>.pdf` before the first filing. The type in the index
describes the archive label. Filing also checks the issued first page,
using OCR when needed. Scope is one configured Module or the active
cohort. A successful Module seed checks only that target, locally.
Check the seed evidence for any deferred papers.

Omit `--dry-run` to install the job. It runs on the first day of March,
June, September and December at 10:15 Singapore time. To refresh on
demand, use `papers refresh --apply` with the same config. Both paths file
eligible papers. `papers file` works offline. A failed refresh leaves the
last verified index in place. Reconnect the archive and repeat to reuse
completed objects. Restore missing source paths before retrying. Exit 2
reports failure and exit 3 flags a filing decision or a target error.

Use `node scripts/install-papers-launchd.mjs --remove` to unload the job.
Remove the optional config block to stop seed integration. Keep the
numbered indexes, PDF objects and private `filing/papers-*.recovery.json`
receipts. For interrupted filing, compare the Module records with the
journal, preserve any edits and retry `papers file --apply`. Never reset a
register to erase a published edition.

## Morning routine

```sh
academic-os routine morning --config "$config" --json
```

Morning checks local records for active Modules and independently configured active Research
projects. It reports open Tasks due on or before the Singapore date, missing do-dates and checks
that could not finish. It uses the local mirrors and writes `stateRoot/morning/index.sqlite` and
`latest.json`. It performs no provider or public writes. Use `--rebuild` to reobserve all targets.
Without `ntulearn.schedulePath`, morning leaves the private library, staged
imports, filing checkpoints and transcripts alone. After [deliberate
opt-in](import-status-contract.md#schedule), it files verified current
editions for enabled active targets using the manual filing operation.
Exit 2 means at least one check had a gap. When Tasks is configured the current
register must match a successful pull for this configuration within one hour.
[Periodic state refresh](#install-periodic-local-state-refresh-macos) pulls every
10 minutes. Run `academic-os tasks refresh --config "$config" --json` to catch up.
Study record gaps and stale pulls leave local due work visible.

### Install the 06:00 LaunchAgent (macOS)

```sh
node scripts/install-morning-routine-launchd.mjs --config "$config" --dry-run
node scripts/install-morning-routine-launchd.mjs --config "$config"
launchctl print "gui/$(id -u)/com.jerome-group.academic-os.morning-routine"
launchctl kickstart "gui/$(id -u)/com.jerome-group.academic-os.morning-routine"
```

The installer checks the Singapore schedule. Verify the loaded job, its private receipt under
`stateRoot/morning-launcher/` and the latest report. The launcher stops its
process group after 60 minutes and records `timed-out` with exit 124. The receipt
retains the timestamp of the last successful run. To remove the job, pass
`--remove` to the installer.

## Operate safely

Keep configs, evidence, journals and credential files private. Use isolated fixtures for tests.
Before mounted writes, prove target containment, ownership and current source bytes.
[Drive safety](agents/safe-drive-testing.md)
