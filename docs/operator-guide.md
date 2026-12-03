# Operator guide

For LaunchAgents backed by designated external storage, follow the private policy, migration and
verification procedure in [`agents/operational-storage.md`](agents/operational-storage.md).

The CLI has `seed`, `audit`, `calendar setup`, pull-only `calendar refresh`, private `calendar
propose`, explicitly authorised `calendar promote`, `tasks provision`, pull-only `tasks refresh`,
in-session exact `tasks apply-plan`, additive `textbooks
catch-up`, read-only `imports status` and `offering readiness`, the unattended `routine morning`, previewed `pinned refresh`, previewed
`curation migrate`, previewed `curation rederive` and separately gated `repair` commands. It does
not orchestrate a week of study or evolve a module's instructions on its own.

## Configure

Copy `academic-os.config.example.json` to the gitignored `academic-os.config.json`. Set the Drive
mount, a private state root outside both Drive and this repository, exactly one active semester,
and explicit semester/module mappings. Optional `research` declares one containing root and a map
of stable project keys to exact folders, status, profile and optional Tasks-list title. Active
Research projects join cohort audit and Tasks refresh; the Morning routine remains Module-only.
Omitting a project's `profile` selects `generic`; `profile: "ureca"` selects only the URECA
additions in the research-project contract.
Add `seedTarget` only for the approved legacy Module seed; a Research-project seed is selected by
its CLI key. Optional Drive API inventory needs an exact target-folder ID under
`driveApi.moduleFolderIds` or `driveApi.researchProjectFolderIds` and read-only
application-default credentials; mounted inventory remains the baseline.

Repair additionally needs the exact module folder ID, a dedicated unmonitored Drive recovery-root
ID, and an existing `snapshotRoot` on a physically separate volume. Its full-Drive OAuth scope is
used only when `repair` is invoked; audit retains metadata-read-only authorization.

Calendar commands need a current ISO-8601 `managementHorizon` and two distinct absolute credential
paths. Authorise scheduled-read credentials only for `calendar.calendarlist.readonly` and
`calendar.events.readonly`. Authorise interactive-write credentials separately for
`calendar.calendars` and `calendar.events`; setup uses calendar-creation authority only after
`--apply`, and Promote is the only event-writing path. Keep both files and the configuration
outside git.

On macOS, a convenient private layout is `$HOME/.config/academic-os/`: keep the downloaded Desktop
OAuth client files as `calendar-read-client.json` and `calendar-write-client.json`, and keep the
separately authorised user credential files as `calendar-read.credentials.json` and
`calendar-write.credentials.json`. These are private files, should be owner-only, and must never be
copied into the repository.

Tasks commands need their own pair of distinct absolute credential paths under `tasks`. The two
Tasks scopes are the whole set Google offers: authorise scheduled-read credentials for
`tasks.readonly`, and interactive-write credentials separately for `tasks` — which necessarily
covers every task list on the account, so the write credential is the one to keep furthest from a
scheduled job. Enable the Tasks API once on the same Cloud project as the Calendar OAuth clients
before the first approval. Mint each file with the shared consent helper:

```sh
node scripts/authorize-google-credentials.mjs \
  --surface tasks --role read \
  --client "$HOME/.config/academic-os/tasks-read-client.json" \
  --scopes https://www.googleapis.com/auth/tasks.readonly \
  --output "$HOME/.config/academic-os/tasks-read.credentials.json"
```

```sh
node scripts/authorize-google-credentials.mjs \
  --surface tasks --role write \
  --client "$HOME/.config/academic-os/tasks-write-client.json" \
  --scopes https://www.googleapis.com/auth/tasks \
  --output "$HOME/.config/academic-os/tasks-write.credentials.json"
```

A refresh token carries the scopes it was granted, so widening a credential means running the
helper again rather than editing the config. `tasks provision --apply` is the only path that uses
the write credential.

The Operations server needs no credentials of its own: it runs the same task operations on the
mini under the same pair.

`textbooks catch-up` needs `textbooks.shelfRoot` — the Textbook shelf relative to the Drive mount,
beside the semester roots, and the configured private `stateRoot` outside Drive. It needs no
credentials. Actual appends need `cc` plus native exclusive rename, atomic exchange and directory
sync support on Darwin or Linux. Preview and no-op runs need no compiler. Apply retains index
captures on the Shelf and durable run intent in private state.

`routine morning` uses `routine.codexPath` for Module passes and `routine.ghPath` for repository
repair. Both are absolute paths because the LaunchAgent starts with a minimal `PATH`. The
Codex CLI ships inside the ChatGPT desktop app at
`/Applications/ChatGPT.app/Contents/Resources/codex`; `~/.local/bin/codex` may still point at a
standalone `Codex.app` that no longer exists, so name the binary rather than the symlink. It uses the Tasks scheduled-read credential and nothing else of its own; `gh` uses whatever
login `gh auth status` reports on the mini.

Set `routine.moduleConcurrency` to an integer from 1 through 4 to cap active Module sessions.
The default is 1. The prelude runs once before any Module starts, and repository repair and
reporting wait for all Module sessions. Start with two slots when measuring a parallel run.
Each slot includes any correction pass and shares the host's and provider's limits.

Set `routine.repositoryCheckout` to a dedicated absolute checkout on the mounted external volume
for scheduled and direct repository repair. A fresh repair fast-forwards that clean `main` to the
captured upstream tip before checking it. Check-only and publication resume keep the existing
checkout revision. Keep the dedicated checkout free of local work.
With the setting absent, the routine checks its own release checkout. Modules-only runs skip this step.

This checkout includes `scripts/setup-calendar-local.sh`, which walks through the two sequential
Google approvals, private config update, setup preview, explicit setup apply, initial Refresh and
optional LaunchAgent installation. It stops before any event migration or Promotion.

## Import destination preflight

Compare active Module importer declarations with an explicit NTULearn configuration before syncing:

```sh
node dist/src/cli.js imports preflight --config academic-os.config.json \
  --ntulearn-config config/courses.json --ntulearn-root /absolute/ntulearn
```

Supply all three options. Both relative NTULearn config filenames and relative course destinations
resolve against `--ntulearn-root`, even when the config is external or the caller uses another
working directory. The command reads JSON and filesystem metadata. It never executes code from
the supplied checkout, loads credentials, contacts a provider or writes config, mounted files or
private State. The existing mounted-target resolver requires a safe, existing private `stateRoot`.

Each active Module needs a safely readable, fully validated Definition. Complete normalized roots
use exact case. Complete canonical aliases can cover the same root. An absent final importer
directory has projected physical identity and can still have configured coverage. A symlinked or
non-directory declared root cannot certify coverage. Interior and curated destinations are
mismatches, and the exact expected root may independently be missing.

Add `--json` for indexed course observations, per-root coverage, Module scope and findings with
remedies. Malformed rows retain independently usable destinations. Duplicate keys and equal or
nested destinations receive every pairwise conflict, with case folded for producer collisions.
Past and future Modules and their identifiable routes are explicit exclusions. Those routes still
participate in file-wide collisions because NTULearn validates all courses before selecting any.
Unresolved mappings and unreadable Modules remain visible beside healthy siblings.

Unknown evidence withholds only conclusions it could change. A missing destination claim needs
every potentially covering course ruled out. An extra route needs every possible configured
Module boundary ruled out. Known matches and independently established findings stay visible.
Keys and site IDs never establish Module identity. Swapped IDs therefore cannot certify or
disprove route ownership.

Exit 0 means a nonempty resolved active cohort has exactly one covering route per safe declared
root and no findings. Exit 1 means known actionable findings with complete evidence. Exit 2 means
unobserved evidence, an empty cohort or an invalid request, retaining known findings where the
report is available. Site-to-Module identity, live provider visibility and later sync safety remain
explicitly unverified. `--apply`, `--semester` and other unsupported options are refused.

## Import status

Check the active Module cohort without starting a sync or reading private importer State:

```sh
node dist/src/cli.js imports status --config academic-os.config.json
node dist/src/cli.js imports status --config academic-os.config.json --max-age-hours 48 --json
```

The command reads Module Definitions and each declared root's `Sync status.json`. It uses the
same configured target boundaries as mounted audit, but writes no observations or other files
and loads no credentials. Research projects and historical/future Modules are outside this
command's cohort. Receipt data cannot substitute for a Module Definition: malformed or missing
controls are reported instead of silently overlooking an additional tutorial site.

| Result | Action |
| --- | --- |
| `current` | The latest attempt completed within the selected freshness window; inspect its counts as needed |
| `stale` | Check the existing sync schedule or arrange an Owner-run sync |
| `running` | Check whether the attempt is still active; a stopped process can leave this status behind |
| `partial` | Review failed publication counts or unread categories in the importer's own report |
| `failed` | Inspect the importer's local run report before retrying |
| `missing` | Deploy the receipt-producing NTULearn version and let the next normal sync publish evidence |
| `invalid` | Resolve the reported file/control/version/clock problem; no successful fallback was inferred |

The default maximum age is 36 hours. It is measured from the complete attempt's `finishedAt`,
with the exact boundary still current. Running, partial and failed attempts never become current
because an earlier successful attempt was recent. The report retains that earlier success for
diagnosis. Exit 0 means at least one Module was examined and all roots are current; 1 means
attention; 2 means invalid or unreadable evidence, including an empty active Module cohort.

The [shared interface](import-status-contract.md) defines fields and rollout. Deploying either
repository independently is supported; missing receipts do not change Module conformance. The
report does not trigger live sync, install schedules, refresh pinned documents or grant permission
to curate or withdraw sources. For source-by-source work, run the module's existing Curation route.

## Offering readiness

```sh
node dist/src/cli.js offering readiness --config academic-os.config.json
node dist/src/cli.js offering readiness --config academic-os.config.json --max-age-hours 48 --json
```

The active Module cohort is grouped into `ready`, `attention` and `unobserved`, retaining excluded
past/future Modules and unresolved mappings. Each Module carries independent control conformance,
import receipt, ordered Source Map material and local Task-list binding evidence. A failed Module
retains healthy siblings. Receipt observation can survive a failed mounted control inspection.

`ready` requires all four checks. Known control deviations, warnings or decisions, material gaps,
valid unbound Task Registers and stale, missing, running, partial or failed imports need `attention`. Missing or invalid
Source Maps, invalid Task Registers, invalid or unreadable receipts, manual-review controls and
failed inspections are `unobserved`. Unobserved evidence takes precedence over attention. An empty
cohort or unresolved mapping also makes the report unobserved. Exit codes are 0, 1 and 2 respectively;
invalid requests exit 2.

Controls are compared with the current contract and canonical pinned bytes. They are not aged by
mtime. The receipt window defaults to 36 hours and `--max-age-hours` applies only to imports.
A Task-list ID counts only after the entire local register validates. It proves a recorded binding;
live Google access and task freshness remain unverified. Destination preflight and learning mastery
are also explicitly unverified. This command loads no credentials, calls no providers and writes
no mounted controls, private history or other files.

Suggested `audit`, `pinned refresh`, `imports status`, `learning materials` and `tasks provision`
commands carry the enclosing Module identity. They are next steps to review and are never executed
by readiness. Existing preview and authorization requirements still govern those commands.

## Learning materials

```sh
node dist/src/cli.js learning materials --config academic-os.config.json
node dist/src/cli.js learning materials --config academic-os.config.json --json
```

This read-only report preserves Source Map unit order, topics and source categories across the
active Module cohort. It checks whether each declared reference resolves to a regular file and
reports missing paths, non-files, empty units and the tutorial blocks' explicit `missing` evidence.
Partial inventory leaves an unseen path `unavailable`; it does not establish absence. A broken
Module retains the results of readable siblings.

Exit 0 means at least one Module was examined and all assessed material is available, 1 means
gaps, and 2 means invalid or incomplete evidence, including an empty active Module cohort.
Availability checks paths, not the contents' correctness, a student's understanding or
learning completion. Use the existing Source Map and Curation routes to reconcile evidence. This
command writes no control, history, Task or Calendar entry and runs no teaching session.

## Calendar terms and authority

Google Calendar owns live items. The private Calendar workspace mirrors them and stores
unpromoted Proposals. An event occupies an interval. A milestone marks a fixed date or instant
without claiming time. A planning marker is a provisional milestone. Cite its standing source,
mark the title and description `Provisional`, and link the Task that will verify its date.

The three Owned calendars are Academic, Commitments and Routine. Selected Observed calendars
supply availability. Refresh retains invited events and their organiser-owned fields. Routine
events are transparent by default. The Management horizon limits ordinary mirroring, while
a recovery or recurrence operation may require a complete provider read.

## Calendar setup

Preview the Owned-calendar topology:

```sh
node dist/src/cli.js calendar setup --config academic-os.config.json
```

The command binds the Google primary calendar as Academic without creating or renaming it. It
reuses exact Commitments and Routine names and reports any missing secondary calendar as
`would create`. Preview does not create calendars or write an incomplete workspace.

After reviewing the preview, create only the missing secondary calendars and persist all three
exact IDs beneath `stateRoot/calendar/`:

```sh
node dist/src/cli.js calendar setup --config academic-os.config.json --apply
```

Rerunning setup is safe: existing calendars are reused and no duplicates are created. The private
workspace also records the Asia/Singapore default timezone and Management horizon. Use `--json`
for the equivalent versioned result. Never commit the workspace, provider responses, credentials,
or the local configuration.

## Calendar refresh

After setup, pull the Live state of all three Owned calendars from the Management horizon forward:

```sh
node dist/src/cli.js calendar refresh --config academic-os.config.json
```

Refresh uses only scheduled-read credentials. It supplies no future cutoff, keeps recurring masters
and dated exceptions compact, and mirrors invitations as read-only context on the calendar where
Google placed them. A clearly misplaced transparent recurring item remains on its actual calendar
and is reported as a non-mutating Placement suggestion.

Reuse an incremental token only for the same calendar ID, Management horizon and supported
query shape. When the binding changes, retain and verify the displaced private mirror before
replacing it with a complete provider read. A failed refresh keeps the old binding and data
marked stale. Absence under a different query cannot create a tombstone or authorise a write.

Repeated runs need no manual token reset. A nonzero result may still have advanced other calendars:
read the named stale calendars and their last successful Refresh in either human or `--json`
output. Do not use stale state for Promotion; rerun Refresh after fixing provider access. The
freshness and deletion-safety boundary is recorded in ADR-0006.

### Install periodic local state refresh (macOS)

Calendar and Task mirrors need to catch up between morning curation sessions. Build, preview and
install the native pull-only job:

```sh
npm run build
node scripts/install-state-refresh-launchd.mjs --config /private/path/academic-os.config.json --dry-run
node scripts/install-state-refresh-launchd.mjs --config /private/path/academic-os.config.json
```

It runs every 30 minutes while the Mac is awake. Missed intervals coalesce; powered-off time is not
made up. Each provider command has a two-minute hard timeout, and the other still runs after a
failure. Healthy runs stay quiet. A service's transition into failure or recovery sends one local
notification; repeated unchanged failures stay quiet.

Inspect and run the exact installed job:

```sh
launchctl print "gui/$(id -u)/com.jerome-group.academic-os.state-refresh"
launchctl kickstart "gui/$(id -u)/com.jerome-group.academic-os.state-refresh"
```

Read `stateRoot/state-refresh/status.json` for each service's last attempt, last successful pull and
exit code. For detailed target failures, run `calendar refresh` or `tasks refresh` directly with the
same private configuration. A failed pull retains the relevant last-good state. Credentials, IDs,
status and scheduler files remain private.

Before replacing an existing schedule, back up its plist outside Drive and verify the copy. Install
and verify the new job first, then remove the redundant daily Calendar job with
`node scripts/install-calendar-refresh-launchd.mjs --remove`. The 06:00 curation job stays separate.
The legacy daily installer remains available for rollback. Remove the new job with
`node scripts/install-state-refresh-launchd.mjs --remove`.

Task-register writes preserve comments, local fields and provenance, and skip unchanged bytes. An
intervening edit, duplicate identity or unsafe path fails the pull instead of overwriting it. Before
a changed register is published, its verified original and a prepared journal land under
`stateRoot/task-register-backups`; a separate verified record follows publication. Retain these
until the result is checked. An interrupted lock needs inspection of its private journal and target
before exact-lock removal and retry. A stopped state-refresh runner likewise retains `run.lock`;
check its recorded process before removing that exact lock. Launcher-level failure/recovery notices
are deduplicated in `stateRoot/state-refresh-launcher` when the state root resolves. Recovery
records contain private task data and never enter git.

## Calendar propose

Refresh first, then prepare one private create Proposal from an input file outside git:

```sh
node dist/src/cli.js calendar propose --config academic-os.config.json \
  --input /private/path/calendar-proposal-input.json
```

The versioned input names a source and one item. Fixed and Routine events use `start` and `end`
objects containing an ISO-8601 `dateTime` with an offset and optional IANA `timeZone`; omitted
timezones default to Asia/Singapore. Timed milestones use `at` and a transparent one-minute
provider representation while consuming no conflict interval; all-day milestones use a
timezone-free `date`. Any item may carry a private `description` that Promotion preserves.

```json
{
  "schemaVersion": 1,
  "source": { "kind": "instruction", "reference": "private-request-1" },
  "item": {
    "kind": "fixed-event",
    "calendarRole": "Academic",
    "summary": "Topology seminar",
    "start": { "dateTime": "2026-08-20T10:00:00+08:00" },
    "end": { "dateTime": "2026-08-20T11:00:00+08:00" },
    "travelBuffer": { "beforeMinutes": 10, "afterMinutes": 5 }
  }
}
```

`kind` is `fixed-event`, `routine-event`, `timed-milestone` or `all-day-milestone`. Fixed events
target Academic or Commitments; Routine events target Routine. Propose reads current Owned mirror
versions, calendar defaults and bounded availability through read-only credentials. Fixed busy
overlaps block and write no Proposal; Routine overlaps warn. Milestones consume no interval.
Only an explicitly supplied travel buffer expands a conflict check. The ready Proposal replaces
the current pending Proposal beneath `stateRoot/calendar/`; Observed event details are reported
only in the transient preview and are not persisted. Propose never changes Google Calendar. Use
`--json` for the deterministic equivalent preview.

`source.kind: "research-project"` is reserved for a private, transparent, singular and
non-recurring Research-project milestone on Academic. It declares `item.evidenceStatus` as
`confirmed` or `provisional`. An update cannot move it, make it public or opaque, turn it into an
event or recurrence, or remove its evidence state. A confirmed research deadline uses an
`authenticated` or `confirmed` source reference, says `Confirmed` in its summary and cites
`Confirmed source:` in its private description. An unconfirmed month window may instead be
promoted as a **planning marker** only when both summary and description say `Provisional`, the
description cites the standing source and points to a verification Task, and neither field calls
it a deadline. Verification later replaces or removes the marker through the ordinary reviewed
Proposal/Promotion path.

Routine-event inputs may also include an explicit `recurrence` array, such as
`["RRULE:FREQ=WEEKLY;BYDAY=MO"]`; the Proposal preserves the recurrence on the created Routine
series.

### NTU academic timetable

The `academic-timetable` input turns a private timetable manifest into one bulk Academic Proposal.
The manifest stays outside git and contains `classes` plus `exams`; classes use `weekday`,
`startTime`, `endTime` and optional `weeks` (`{ "from": 2, "to": 13 }` or `{ "week": 12 }`).
An omitted `weeks` field means Wk1-Wk13. The built-in NTU AY2026-27 Semester 1 date map applies
official public-holiday and no-class exceptions, and emits Google recurring-series rules for
bounded multi-week classes. Exams are one-off timed events. Both classes and exams are private,
busy Academic events.

Example shape (use a private absolute input path):

```json
{
  "schemaVersion": 1,
  "source": { "kind": "ntu-timetable", "reference": "private-manifest-1" },
  "item": {
    "operation": "academic-timetable",
    "calendarRole": "Academic",
    "term": "AY2026-27-S1",
    "classes": [
      {
        "key": "mh0000-lecture",
        "summary": "MH0000 lecture",
        "weekday": "MO",
        "startTime": "09:30",
        "endTime": "11:20",
        "location": "Example room"
      }
    ],
    "exams": [
      {
        "key": "mh0000-exam",
        "summary": "MH0000 exam",
        "date": "2026-11-24",
        "startTime": "13:00",
        "endTime": "15:00"
      }
    ]
  }
}
```

Propose checks every expanded occurrence against current Owned and selected Observed availability,
then writes one private bulk Proposal. Review its exact event count, recurrence exceptions,
locations, exam dates, conflicts and warnings before promoting. A room list from a timetable is
kept on one event; it does not create overlapping copies.

### Routine-series migration

The initial Routine migration uses the same Proposal path. Supply reviewed provider identities from
the current Academic mirror; labels are only human context and never identity:

```json
{
  "schemaVersion": 1,
  "source": { "kind": "routine-migration", "reference": "reviewed-2026-08" },
  "item": {
    "operation": "routine-migration",
    "reviewedSeries": [
      {
        "providerIdentity": {
          "calendarRole": "Academic",
          "calendarId": "private-academic-calendar-id",
          "eventId": "private-sleep-series-id"
        },
        "label": "sleep"
      },
      {
        "providerIdentity": {
          "calendarRole": "Academic",
          "calendarId": "private-academic-calendar-id",
          "eventId": "private-exercise-series-id"
        },
        "label": "exercise"
      }
    ]
  }
}
```

The preview is one Proposal containing exact whole-series moves, already-completed moves and
identities requiring a human decision. It never selects by title alone. Promote that reviewed
Proposal explicitly; the move preserves the recurring master and exceptions, changes only an
opaque master to Routine's default transparency, and leaves reminders and other event fields
alone. Reread verification and post-Promotion Refresh must prove every approved series moved.
Past occurrences may appear under Routine after the move but remain outside forward Routine
management. Repeating the migration preview reports completed series and proposes no duplicate
moves.

## Calendar promote

After reviewing one ready Proposal, authorise that exact ID:

```sh
node dist/src/cli.js calendar promote proposal-0123456789abcdef01234567 \
  --config academic-os.config.json
```

Promote Refreshes first and blocks without writing when required state is stale, a blocking
conflict has appeared, or the Proposal's provider version changed. A valid create uses a stable
private idempotency key, rereads the created event from Google, appends one private Promotion
journal record, then Refreshes the verified event into the workspace. A safe retry reports
`retry` without creating or journalling twice. Human and `--json` reports distinguish `promoted`,
`stale`, `blocked` and `retry`; stale or blocked results exit 3.

For a `routine-migration` Proposal, Promotion moves each approved recurring master by its exact
Academic and Routine IDs, verifies the resulting series and exceptions, journals the batch once,
then Refreshes. It never promotes entries listed as requiring a human decision.

### Availability and recovery limits

Preview and every additional Promotion write use one assessor. It resolves the actual
master, instance or immutable future boundary, compiles the exact payloads and exception actions,
then checks intended occurrences against each other and live availability from all Owned and
selected visible Observed calendars. The transport writer executes that plan without choosing
another anchor, remaining count or replay action. Stored intervals, digests and calendar counts
are display evidence; they cannot authorize a write.
Each preview and every additional write requires current exact `accessRole: owner` for all three
configured Owned calendars. Missing, malformed or weaker access refuses; an old workspace role
binding cannot authorize a formerly owned calendar. Selected Observed calendars can remain readers
and supply availability without becoming write targets.

Busy recurrence coverage supports one DAILY or WEEKLY RRULE, positive INTERVAL, finite COUNT or
inclusive UNTIL, weekly nonordinal BYDAY/WKST and supported EXDATE values. COUNT counts base
positions before exclusions or cancelled instances. RDATE, other rule parts, uncertain exception
remapping and exhausted occurrence, iteration or provider-page budgets refuse the whole operation.
There is no implicit future cutoff. Complete source inventory, including sparse cancellations,
uses paginated stored-resource reads without the mirror's Management horizon when absence or
mapping matters. Future scope preserves prefix events by original identity; an actual start moved
across that boundary does not change its membership.

Singular timed boundaries use exact offset instants. Recurrence and busy all-day conversion support
UTC and Asia/Singapore, with Singapore local dates from 1982-01-01 onward. Each generated start/end
must agree with installed Intl timezone data; the review binds the expansion engine, ICU and
timezone-data versions. All-day ends are exclusive and use the actual calendar timezone. Other
zones or unsupported dates refuse a busy occupancy change. A timed offset expresses an absolute
instant; its declared zone determines the recurring wall time, including provider-normalized UTC
representations.

Cancellation, transparent milestones and structurally occupancy-preserving metadata writes do not
require finite busy expansion. Unbounded metadata edits remain supported when geometry, recurrence,
blocking policy and calendar conversion stay unchanged. Routine keeps its role-based warning
policy; recurring Routine warnings cover the anchor only and do not claim complete enumeration.
Malformed geometry still refuses before an exemption is applied.
Future cancellation uses the exact live provider instance's master and original-start identity
as its boundary; it does not enumerate an unbounded prefix. It trims RRULEs and removes known
future overrides. RDATE or unknown positive recurrence lines refuse before trimming because the
current cancellation plan cannot remove their future positions exactly.

Every unjournaled legacy Proposal requires re-preview. Version 2 review evidence binds intent,
originals, complete inventories where needed, the exact plan, coverage, calendars and relevant live
availability. Recovery accepts only the plan's exact original state or an exact accepted prefix,
including content and idempotency identity. Every remaining trim, move, create or replay reassesses
availability. A refusal preserves accepted effects and performs zero additional writes. Unknown
partial state requires reconciliation; a missing unrecorded cancellation cannot distinguish an
accepted delete from an independent deletion and therefore requires reconciliation too. Completed
receipts permit strict read-only verification and finalization, never repair writes.

Google provides no transaction spanning these observations and writes. Another actor can change
availability after assessment. Fixture checks establish the local request and recovery behavior;
real-account Calendar parity requires separately authorized live verification.

The CLI surface is `calendar setup`, `calendar refresh`, `calendar propose` and `calendar promote`.
Only `calendar promote <id>` mutates events. Setup previews any calendar creation before applying
it, and the initial Routine-series migration is one previewed Proposal rather than a special
command.

## Tasks provision

Preview one Module's Google Tasks list:

```sh
node dist/src/cli.js tasks provision --config academic-os.config.json \
  --semester Y2S1 --module MODULE_CODE
```

Select one Research project instead with a mutually exclusive target:

```sh
node dist/src/cli.js tasks provision --config academic-os.config.json \
  --research-project example-project
```

The command reports what it would do — `would adopt` for an exact title match, `would create` for
a missing one — and creates nothing and writes no register. A Module title is its code; a Research
project title is `taskListTitle` or its folder name. Adding `--apply` adopts or creates the list and
writes the target's Task Register with the exact list ID. Selected Modules use the
JSON record and selector under their shared owner. Legacy Modules and Research projects
use their existing Task Register file.

Seeding writes the register before the list exists, so a register naming no list is one waiting
for this command: provisioning adopts or creates the list and writes the ID into the skeleton it
finds, keeping any rows already there.

Rerunning is safe. Once the register names a list, provisioning verifies that list still exists,
reports `bound` and leaves the register's rows alone — the persisted ID is the target's task-list
identity from then on, and a retitled list stays the same list. Two lists sharing the requested
title are a conflict the Owner resolves in Google; a register naming a list Google no longer has fails
rather than silently adopting a different one.

### Task terms and authority

A Task represents work to complete. Its do-date is a calendar day planned for doing the work.
A Calendar milestone represents a fixed deadline. The academic target's Google Tasks list
owns current provider state. The private Task register mirrors it and retains local provenance.

A source occurrence identifies the logical work independently of its Google Task ID and title.
An Owner dismissal cites the exact occurrence and verified alias identities, and prevents
regeneration. A generation receipt records the verified provider snapshot, register generation,
configuration binding and observation time. An interrupted operation retains its exact intent and
same operation ID until provider and register readback agree. See [task recovery](task-recovery.md).

## Tasks refresh

Pull the live lists of the whole monitoring cohort—active-semester Modules and active Research
projects—into their registers:

```sh
node dist/src/cli.js tasks refresh --config academic-os.config.json
```

Refresh uses only scheduled-read credentials and never writes to Google. The live list wins for
every task Google knows: ticks, retitles and do-date changes land in the register, and a task
created on the phone arrives as a new row. A row Google no longer has becomes `cancelled` rather
than disappearing, and a row with no `task_id` — one an interactive session wrote but has not
pushed — survives untouched. Provenance is the register's own, and a pull preserves it.

Cancellation reaches the rows the register holds, so it takes two pulls to see: the one that first
mirrors a task, then the one after it was deleted. A task created and deleted between the same two
pulls never enters the register at all — a `cancelled` row exists to explain where a tracked task
went, and inventing one for work the register never saw would say the opposite.

Add `--semester` and `--module` to refresh one Module, or the mutually exclusive
`--research-project` to refresh one project. A nonzero cohort result may still have refreshed other
targets: stale targets keep their last-good register and report why. Reading a
stale register is fine when its staleness is named; the register is a mirror, so the fix is a
rerun rather than an edit.

## Tasks operations

Routine Module and Research-project MCP writes use create/change/complete and their Research equivalents with normal arguments. Read the register first, select exact returned task IDs, and verify provider/register readback. No caller-authored plan, cloud policy or completion attestation is required. Titles, notes and date-only changes are supported. A completed checkbox makes no academic mastery claim.

The CLI below and explicitly managed plan workflows retain the exact-plan protocol. Stored status reads retained receipts without contacting Google:

```sh
node dist/src/cli.js tasks refresh --config academic-os.config.json --json
node dist/src/cli.js tasks status --config academic-os.config.json --json
node dist/src/cli.js tasks apply-plan --config academic-os.config.json --plan /private/task-plan.json --json
```

For an optional managed workflow, TaskExecutionPlan schemaVersion 1 contains operationId, target {kind,key,title}, listId, expectedSnapshot, operation, policyVersion, and a stable sourceOccurrenceId for creates. The operation is create {title,provenance?}, change {taskId,title?}, complete {taskId}, or cancel {taskId}. Descriptions/notes are refused. Dated/timed placement is refused while the separate native timing adapter is unavailable. The Mini returns conflicts instead of changing the plan. New Module completion plans come from the configured producer route below; creation, title changes, cancellation and Research-project operations retain their existing exact-plan contracts.

For optional source-backed academic completion, call `tasks_completion_capabilities`, then `tasks_read_register` for its configured semester/module. Match the exact open task ID. Call `tasks_discover_completion` and `tasks_prepare_completion` with that semester, module and `task_id`; require one eligible completion and `status: prepared`. The service retains the original producer packet, source acquisition evidence and immutable plan before returning its `tasks_apply_plan` call. Apply the returned `call.arguments.plan_json` unchanged. Completion callers supply no policy, source path or operation ID. Raw apply, a `tasks_complete` call with `plan_json`, and CLI apply require this retained binding. Ordinary `tasks_complete` calls change the checkbox directly.

Preparation reads the official register and acquires particular authority from the configured private catalog. First send holds the catalog publication owner across backup, final official read, original-packet revalidation and provider send. Missing configuration/catalog, changed policy, stale source or snapshot, and ambiguous task authorization refuse new sends. Repeated preparation returns the retained original packet while it remains valid. Uncertain, verified and applied journals reconcile their original plan before requiring producer availability; they never resend. Stable effect reservations and exact-identity legacy sent journals fence rotated operation IDs.

### Exact completion attestation

The configured source can be a standing `academic-os-planning/1` input with `authorizations: []` and no `policyVersion`. Its original scoped policy, coverage, source reference, coordination version and validity remain intact. Installing it returns `standing-source-installed`: this is non-executable evidence, with full semantic validation deferred to the pinned producer for each particular completion. It grants no completion authority.

Discovery returns `attestation-required` and exact source context when a standing projection has a unique native task binding. The module agent may relay the Owner's explicit finished instruction through `completion_attestation_json` on `tasks_prepare_completion`. The capability result lists its required fields. Bind its stable attestation ID, agent/source reference and actual reported time to the exact target/list/task and discovered source version, occurrence and range. The service cannot authenticate chat; it records the declared module-agent assurance honestly. A study activity, title match or inferred completion is insufficient.

Preparation resolves only that attested task, preserves the standing source's original evidence age, and calls the unchanged producer's publish/validate/acquire stages before retaining any apply call. Producer prerequisite, source-version/range, Owner-rule, freshness and baseline checks still apply. A changed standing source is published under the same owner and invalidates old first-send admission. Original uncertain operations still reconcile without another send.

The native source coordinator stages the real policy projection through the fixed source path and the existing local publisher; the Owner does not need to construct policy JSON. If no projection or exact legacy binding exists, the service reports the exact selector and asks which versioned assignment/occurrence and unit range it represents. Do not invent a mapping, backfill completion from activity, or install synthetic fixtures. Source clarification remains a data requirement when it cannot be established from genuine records.

### Installing a completion catalog

Configure `tasks.planning` privately with `releaseRoot`, `manifestSha256`, `sourceCommit`, `privateRoot`, `environment`, `accountId`, `sourceIdentity` and optional `catalogSourcePath`. The release root is the pinned producer runtime; the planning root is canonical, owned, mode 0700 and outside repository/Drive storage. Environment/account/source identity are exact installed bindings; `sourceIdentity` must equal the catalog's `sourceRef`. Omitting `catalogSourcePath` permits no local publication. No Module MCP argument chooses these values.

An authorized native bridge stages Owner-approved cloud evidence at that fixed source path as a mode 0600 ordinary private file. Its JSON envelope contains exactly `schemaVersion: 1`, `expectedPriorDigest`, `catalog` and `acquisitionEvidence`. `catalog` is the original producer catalog or catalog input; retain original policy/authority times and attribution in `acquisitionEvidence`. Use `expectedPriorDigest: null` only for an absent current catalog; otherwise supply the last retained `catalogDigest` from publication. This repository does not implement or authenticate that cloud-to-local bridge.

```sh
node dist/src/cli.js tasks publish-completion-catalog --config academic-os.config.json --json
```

The local publisher runs pinned producer publish/validate, binds scope/source identity, and compares the exact previous catalog digest under the same owner used for first sends. Stale evidence, a rollback/conflicting revision or a changed staged file refuses publication and preserves the current catalog. It retains original staged bytes and acquisition evidence privately; service acquisition time does not renew policy age. Successful output includes the installed `catalogDigest`. A configured file, hash, local publication or producer report proves neither cloud authorship nor current cloud selection; freshness is bounded by the original evidence timestamps. Runtime deployment and native acceptance remain separate verification.

Effect reservations are permanent. Retry the identical original operation after a known-unsent failure; preserve all packets, journals and recovery evidence for an uncertain effect. There is no reset command. If expired original authority blocks a proven known-unsent attempt, a separate reviewed recovery change is required; changing IDs or deleting evidence is not a recovery route.

Keep the same operationId and identical plan across retries. Provider ambiguity is retained before sending a mutation. A returned ID is saved before verification, preserving provenance through recovery. An unknown-ID create stays uncertain; another operation ID for the same source occurrence is blocked. Inspect and reconcile exact retained evidence rather than clearing locks, changing IDs or matching titles. A newly planned operationId may reclaim only exact prior null-ID prepared or definitively rejected no-effect evidence. Unknown, verified and applied reservations remain fenced.

The outcomes are applied, conflict, uncertain and failed. Applied requires verified provider state and verified local register/receipt publication. Conflicts and unavailable timing cause no provider mutation. An uncertain result may already have changed Google and cannot justify resending. Canonical local ownership serializes cooperating executors; unrelated remote UI edits remain a race without provider conditional writes.

Record an explicit terminal owner decision independently of provider cleanup:

```sh
node dist/src/cli.js tasks record-lifecycle --config academic-os.config.json --decision /private/owner-decision.json --json
```

The private decision is a TaskLifecycleEntry containing exact target/source occurrence, owner-dismissed or completed disposition, recordedAt, evidenceRef and retained canonical provider bindings. Aliases require verifiedAt and evidenceRef. This writes only private lifecycle evidence and never mutates Google or generated mirrors. Private owner identities belong in the decision file, never repository source. Titles alone cannot supply dismissal authority.

Direct CLI create/change/complete/cancel aliases retain their exact-plan migration route. Ordinary MCP operation names accept normal arguments directly; `plan_json` is optional and selects the managed route. `tasks_sync_capabilities` advertises direct mode with `requiresPlan: false`; read-register still exposes snapshots for optional plans. Missing plans do not block ordinary MCP writes.

Before rollout, refresh every client's tool schema and instructions, verify both Module and Research-project complete/change/create callers, then deliberately build/restart the resident runtime. A source checkout change does not update its already loaded process. The existing 30-minute pull job remains the periodic backstop. After authorized rollout, use official refresh/readback and separately verify current native placements and owner constraints.

## Operations server

The mini serves this repository's task operations to every machine on the Tailnet, so an agent in
a configured target folder anywhere reaches them with no clone, no Node and no credential file. Build the
current CLI, then install the resident per-user LaunchAgent from this checkout:

```sh
npm run build
node scripts/install-operations-server-launchd.mjs \
  --config /private/path/academic-os.config.json
```

`--dry-run` prints the plist it would install and installs nothing. The job is resident rather
than scheduled: launchd starts it at login and restarts it whenever it stops, so a rebooted mini
is reachable again without anyone starting it. It writes its plist under `~/Library/LaunchAgents`.
With `--storage-policy`, its log is under the policy's `logRoot`; otherwise it logs to
`~/Library/Logs/academic-os/operations-server.log`.

The server binds the mini's tailnet addresses and only those, on port `8765`, and serves MCP over
Streamable HTTP at `/mcp`. A mini signed out of Tailscale has no address to bind and the server
refuses to start, which is the intended failure:
reachability on the Tailnet is the whole of the authorisation, and there is no token to add
(ADR-0011). Second machines register the URL once at user scope — `machine-setup.md` is their
whole checklist.

Four Module compatibility tools are served: `tasks_create`, `tasks_change`, `tasks_complete` and
`tasks_read_register`. Four parallel Research tools are also declared:
`research_tasks_create`, `research_tasks_change`, `research_tasks_complete` and
`research_tasks_read_register`. The Module tools take `semester` and `module`; the Research tools
take the stable `research_project` key. Research create additionally accepts `claim`, `meeting` and
`deliverable` provenance beside the shared fields.

Both surfaces use direct create/change/complete calls by default. A read pulls the live list and returns verified rows and provenance. Optional managed calls supply matching `plan_json` or use `tasks_apply_plan`; optional academic completion uses its separate preparation tools. Target configuration is reloaded for each call; missing targets are refused rather than guessed.

MCP `isError` marks a failed or uncertain direct operation. A verified provider write remains `applied` if its follow-up register refresh fails: refresh before another write rather than duplicating the effect. Inspect register freshness separately. Managed calls retain their original plan/operation ID for journal reconciliation. Lost responses never authorize a blind replacement create.

Inspect the loaded job, watch it serve, and restart it:

```sh
launchctl print "gui/$(id -u)/com.jerome-group.academic-os.operations-server"
```

```sh
launchctl kickstart -k "gui/$(id -u)/com.jerome-group.academic-os.operations-server"
```

Verify from a second tailnet machine rather than from the mini — reaching it over the Tailnet is
the thing being tested:

```sh
curl -s -X POST http://<mini-magicdns-name>:8765/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Then create a task through the tool surface, watch it appear in Google Tasks on the phone, and
read the register back: the row should carry the returned task ID and the provenance Google never
saw.

Remove the exact job and plist:

```sh
node scripts/install-operations-server-launchd.mjs --remove
```

## Textbooks shelf migration

The one-time pass that brings an existing shelf into the system, in the order the index depends on:
sweep, one review, renames, then the index. It is run once, before the first catch-up.

Sweep the shelf into a review sheet:

```sh
node dist/src/cli.js textbooks sweep --config academic-os.config.json
```

The sweep reads the shelf and writes nothing but the sheet, at
`stateRoot/textbooks/shelf-review.yaml`. It refuses to overwrite a sheet that is already there,
because the second the sheet exists it is the Owner's working copy. Every book the index does not
already name gets a line carrying its filename, its checksum and the Book key the sweep derived —
and where the sweep cannot derive one, a `SETTLE` comment saying what to decide. Three things ask:
a name the codified naming does not accept, a default key another book already holds, and bytes a
book already on the shelf carries.

Settle the sheet. `rename` is the filename the book should end up carrying and is left blank to
keep the name it has; `key` is the Book key the Shelf index will hold it under. A key is immutable
once a chapter filename cites it, so a collision is qualified here once — `Isaacs_FGT` beside
`Isaacs_CT` — and never again. A blank key is unsettled and the migration refuses to run.
`division` — the book's own word for how it divides itself — is asked of nobody and blank is the
expected answer: no filename carries it and the first cut from a book without one parks until the
Owner records it (ADR-0009). The sheet takes one where the Owner already knows it, which is the
only saving on offer without opening the book.

The settled collision keys and the approved renames are what the migration was authorised by, so
they are recorded on the issue that ordered the migration — the sheet itself never leaves private
state.

Preview the settled sheet:

```sh
node dist/src/cli.js textbooks migrate --config academic-os.config.json
```

The preview holds the sheet against a fresh listing and a fresh checksum of every book in it, and
reports everything left to settle at once rather than one problem per run. A shelf that has moved
under the sheet — a book arrived, a book left, a copy was replaced — blocks the whole run, and the
answer is to delete the sheet and sweep again. So does a rename that would land on a book that is
still there, a rename that still does not follow the codified naming, and a key another book or an
existing entry already holds. Blocking exits nonzero and touches nothing.

Apply it once the preview is clean:

```sh
node dist/src/cli.js textbooks migrate --config academic-os.config.json --apply
```

Renames run first and the index last, because the index records final filenames. Every rename is a
write to the Owner's own books, so each one refuses a target anything on the shelf already carries
rather than replacing it. One canonical journal under `stateRoot/journals/textbooks/`, keyed by
the canonical Shelf path, records exact intent and observed effects. Same-host commands using
the same configured canonical state root share one mutation owner across planning and publication.
Different devices, state roots, manual editors and sync clients remain outside this coordination.

The index publishes through a synced hidden proposal and atomic exchange. The proposal name then
retains the original index permanently, even after success, preserving later writes through old
open descriptors. Captures are recovery documents, not active catalogs. Their exact paths appear
in the report. Never delete, move or merge one automatically. A late Owner edit may be retained
there while the proposed index is already canonical; that reports `partial` and
`published-unconfirmed`, with a nonzero exit status.

An unresolved run fences new apply. Observe its exact recorded identities and hashes without
changing the Shelf:

```sh
node dist/src/cli.js textbooks reconcile --config academic-os.config.json --run <run-id> --json
```

A later owned apply can acknowledge a proved applied or unapplied run. Partial observations name
the exact paths requiring inspection and remain fenced. No automatic rollback or second exchange
is attempted. A checksum is fresh evidence, not an atomic condition on rename. Namespace changes
after the last check can still move a substituted source; readback reports partial work and
withholds the migration index batch. Configured-mount, Drive-sync and power-loss recovery require
their own evidence.

Verify with a catch-up: after a clean migration `textbooks catch-up` has nothing to append and
nothing to park, which is the baseline the daily pass runs against from then on.

## Textbooks catch-up

Diff the Textbook shelf against its Shelf index. The default is a non-mutating preview:

```sh
node dist/src/cli.js textbooks catch-up --config academic-os.config.json
```

Review what it would append, then add `--apply`. An append lands beneath the entries already
there, comments and ordering intact; renaming or removing an entry is the Owner's own edit, and
the command has no path that does either.

A book is appended when its filename follows `<Title> <N>e <Author surnames, comma-separated>.pdf`
— the edition token only where the book has one, `Solutions` trailing a solutions manual — and its
default Book key, the first author's surname, is free. Three things park instead: a name the
codified naming does not accept, a key an entry already holds, and bytes already indexed under
another name. Parking exits nonzero and stops nothing else: the clean books of the same run are
appended, and the parked ones wait for the Owner. A book renamed on the shelf therefore parks as a
duplicate rather than moving its entry.

An appended entry carries no `division`. The book's own word for how it divides itself — Chapter,
Lecture, Part — is in the book rather than in its filename, so the Owner records it once and the
first chapter cut from that book parks until they do (ADR-0009).

The shelf's `Archive/` is invisible to the catch-up, retired books and all — as is any other folder
on the shelf, so books live directly on it. Everything else sitting directly on the shelf is read as
a book, so anything there that is not a cleanly named PDF parks on every run until it is renamed or
archived. Two exceptions are the mount's own artifacts rather than anything the Owner put there:
dot-files, and the `Icon\r` that whatever set a folder's icon writes back. Neither is a park the
Owner could ever clear, so neither is one (ADR-0010).

A book the index already names by filename is left unread, which is what keeps a run from pulling
the whole shelf down the Drive mount. Replacing a copy in place under its old name therefore leaves
its entry and its old checksum standing; the disagreement surfaces at the next cut from that book,
where the Textbook procedure verifies the checksum before it cuts.

## Morning routine

One firing maintains every active Module, including when no new material arrived, and leaves the
Owner either silence or a single issue. A manual run starts real Module sessions and writes their
permitted maintenance; use it only when intending that operational run:

```sh
node dist/src/cli.js routine morning --config academic-os.config.json
```

The order is fixed and every step is isolated from the next. First the deterministic prelude:
importer health at a 24-hour maximum age, Shelf catch-up's clean appends and parks, then every
cohort module's Task register pulled from its live list. Non-current importer evidence is visible
independently of the model's report and defers withdrawal decisions. Then one headless Codex
session per module, in sequence, each running that module's Maintenance route and existing seeded
procedures in its own folder. A session that fails or breaks becomes a failure line and the next module starts. Sessions have no elapsed-time limit; a log that stops accepting output or closing fails the session. A private routine/run.lock excludes overlapping runs. If interrupted, inspect the lock and any detached session process before removing the exact lock; never clear it while a writer remains. Manual
same-day reruns preserve separate attempt artifacts. The routine never compiles LaTeX, never
creates a task, and never writes to Google.

When a valid first pass leaves only safely repairable deterministic findings, the controller can
give it one fresh correction attempt before writing the private report. Both attempts preserve separate artifacts. Invalid journals, importer/preflight
failures, unreadable results and Owner parks suppress this automatic retry. Earlier completed work
is retained in the final report; only verified resolution removes the earlier audit failures.

Before each session, the controller gathers a deterministic contract audit, importer observations
and learning-material gaps into a private work order. It preserves readable original control bytes,
then supplies the work order in the prompt. The session checks nine domains: import health;
structure/controls; curation; tasks/calendar; learning sources; textbooks; assessments/projects;
cheatsheets/builds; documentation/lifecycle. Every current Module rule belongs to exactly one
domain, including rules whose action is an Owner-led transition rather than unattended repair.

The Maintenance route permits source-backed upkeep of mutable controls and references, existing
precedented curation, and harmless missing empty directories already approved by the Definition.
The mounted-write checks in `docs/agents/safe-drive-testing.md` still apply. Structural decisions,
pinned changes, destructive corrections, annotated work, academic authoring and external Task or
Calendar writes stay with their existing Owner-led routes. After the session, a fresh audit exposes
residual deterministic failures and regressions even if the model reports success. This does not
prove the semantic correctness of every edit; parked questions still require review.

Each session runs on `gpt-6-luna` at max reasoning effort, sandboxed to the module folder it
was pointed at, plus only its private per-attempt `write-journal/` directory. Model, effort and sandbox are all stated on the command line
rather than taken from the machine's `~/.codex/config.toml`, so retuning Codex for something else on
the mini cannot change what curates the degree. The pass reports through its final message, which
the CLI validates against a schema and writes to `result.json` itself — the model is never asked to
remember a file (ADR-0018).

Then the routine runs bounded public repository repair, purges its own ordinary exhaust — session
directories older than seven days, reports older than thirty — and writes the private daily report.
Repository repair evidence and weekly migration snapshots remain outside those purge roots.

### What lands where

Under `stateRoot`, both named by the offering's calendar day:

- `routine/reports/<date>.md` — the morning's full report, every day, in one fixed format: the
  prelude's three steps, then per module its curated, rederived, superseded, withdrawn, parked, doc
  writes, failures and noted, its nine-domain coverage, then what the purge removed.
- `routine/sessions/<date>/<module>/attempt-*/` — that pass's `result.json`, the `result-schema.json` it was
  held to, its `session.log`, `work-order.json`, `audit-before.json`, `audit-after.json`,
  `validated-outcome.json` and
  `original-controls/` backups and `write-journal/`. Each invocation preserves a separate recovery
  snapshot, including same-day reruns. These remain private and share the session retention period.
  The report includes independently detected failures as well as the model's result.

The fixed `write-journal/operations.jsonl` records paired intent/result entries for mounted writes.
The controller checks its schema, paired operations and coverage of reported or observed changes;
missing, malformed, refused or failed evidence remains visible. This checks the record and its
observed correspondence, not the truth of every proof the model supplies.

Nothing outside those two directories is ever purged, and inside them only entries named for a
calendar day are (ADR-0018).

### Scheduled repository repair

The morning writes private reports. The weekly model session reviews current protected main,
resolves eligible originating issues autonomously, and asks for genuine Owner decisions in its
Codex task. A failed-run notification carries no approval. Existing weekly issues keep their
notes and evidence.
[`docs/agents/weekly-maintenance.md`](agents/weekly-maintenance.md) describes the workflow
and historical publication protocol.

The same launcher runs repository checks after Module maintenance. Green checks dispatch no model
workers. A new eligible failure gets a bounded implementer and independent reviewers; protected
exact-head checks, fresh base and resolved findings gate automatic merge. Post-merge verification
and clean primary rollout are separate outcomes. Unsupported or unverified work stays visible in
private checkpoints and the originating issue. Discover the check-only and read-only status
operations through `capabilities index`.

Module coverage still requires each domain exactly once with nonempty evidence. Quiet means
`checked`, `maintained` or `not-applicable`, with no parks, failures or awaiting evidence. A narrow
recovery cannot clear a broader scope. Historical unknown incidents survive rollover; retiring an
issue after verified transfer records where its work went, not that it was fixed.

A pass's `noted` bucket asks for no decision. Daily private reports, retained checkpoints and the
read-only status operation distinguish missing evidence. Failure to write the private report
produces a nonzero exit.

### Install the 06:00 LaunchAgent (macOS)

Build first. Run the installer from a shell with the full toolchain on `PATH`, including npm,
TeX and Poppler. The job snapshots that shell's exact `PATH`. Every colon-separated entry must
be absolute. Empty or relative entries are refused. Preview the job:

```sh
node scripts/install-morning-routine-launchd.mjs --config "$PWD/academic-os.config.json" --dry-run
```

Then install it. The Mac's timezone must be `Asia/Singapore`; the installer refuses otherwise, since
the schedule is pinned to the offering's clock:

```sh
node scripts/install-morning-routine-launchd.mjs --config "$PWD/academic-os.config.json"
```

It writes `com.jerome-group.academic-os.morning-routine` into `~/Library/LaunchAgents`, boots out any
running copy first, and bootstraps the new plist into the user's GUI domain. `StartCalendarInterval`
at 06:00, `RunAtLoad` false, both streams to `/dev/null` — the dated report is the record. launchd's
stock coalescing applies: a slept-through 06:00 runs once on wake, and time powered off or logged
out is not made up.

Reinstall after relocating a toolchain or changing the shell's `PATH`. A rebuild or kickstart
keeps the loaded job's old environment. After installation, confirm `EnvironmentVariables.PATH`
in the plist and the environment reported by the loaded job:

```sh
plutil -p "$HOME/Library/LaunchAgents/com.jerome-group.academic-os.morning-routine.plist"
launchctl print gui/$(id -u)/com.jerome-group.academic-os.morning-routine
```

The periodic state refresh is a separate LaunchAgent and this installer never touches it.

```sh
node scripts/install-morning-routine-launchd.mjs --remove
```

Force a run without waiting for tomorrow:

```sh
launchctl kickstart -k gui/$(id -u)/com.jerome-group.academic-os.morning-routine
```

## Seed

Supply an approved Profile and Definition. The legacy `seedTarget` selects a Module; the default is
a non-mutating preview:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --profile /path/to/approved-profile.md \
  --definition /path/to/approved-definition.yaml
```

Review every operation, then add `--apply`. Apply is additive: any conflict blocks publication;
existing content is never overwritten, moved, renamed or removed. After validating the staging tree,
apply claims a new final directory exclusively and durably records its device/inode before adding
files. This preserves a folder that appeared after approval: directory rename could replace an empty
folder. Publication can leave a partial target; resume requires the recorded root identity. A root
created without a durable claim after interruption refuses resume and needs manual reconciliation. An
interrupted apply retains its append-only journal under `stateRoot`. Rerun without `--resume` to
recheck the target and show completed/remaining operations; continue only when it reports
`safely-resumable`, using `--apply --resume`. Keep that journal as recovery evidence until the
result is settled.

Module contract 7 and Research-project contract 3 change publication conduct only. Existing
version-6 Modules and version-2 Research projects retain their layouts; deliberately review the
new contract and acknowledge its version in the locally authored Definition. Pinned refresh does
not own that stamp. Earlier versions retain their structural transition requirements.

Every seed includes `CONTEXT.md` as the module glossary and an initially empty `docs/adr/` for
decisions; an empty ADR directory means no qualifying decision has yet been recorded. It also writes
the six pinned files — the `AGENTS.md` router, the four `docs/` procedures and the teaching
preferences in `70 Learning/templates/` — from this repository's `seed-templates/`, with
`MODULE_CODE` replaced by the module's code. They are the module's whole instruction set, and audit
diffs each copy back against its template. Module-specific facts and decisions belong in
`CONTEXT.md`, `docs/adr/` or the Profile; an evidenced standing teaching preference may use the
optional unseeded `70 Learning/preferences.local.md` overlay.

The Teaching workspace is seeded whole, for every module, whether or not that module will use it:
the four activity areas under `70 Learning` with their `records/`, the LaTeX template set and
teaching preferences in `templates/`, and `GLOSSARY.md`, `RESOURCES.md` and `REVISIT.md`. Beside
the workspace, `00 Module Admin/01 Module Records.json` selects the Definition and the
three initially empty JSON records. Module research fills the ordered Source Map,
`tasks provision` binds the unbound Task Register to its list, and the Textbook
procedure appends each documented extraction. The
eleven files in `templates/` are required by name, so the set survives; a `.tex` among them is the
module's to edit where the difference is functional, so audit checks that it is there rather than
diffing it back. `preferences.md` is the exception and is diffed, under MF-AGENTS-004 with the rest
of the pinned set.

Select a configured Research project explicitly by stable key:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --research-project example-project \
  --profile /path/to/approved-project-profile.md \
  --definition /path/to/approved-project-definition.yaml
```

Research-project seed uses the same preview, `--apply`, `--resume` and `--json` boundary. It
resolves the exact configured research root and folder, preserves mount artifacts, refuses every
conflict, journals additions and verifies the published tree. The caller-supplied Profile and
Definition replace their generic seed bodies; the remainder comes from
`seed-templates/research-project/`, with `{{PROJECT_NAME}}` interpolated. The universal seed has no
NTULearn directory. `profile: ureca` adds only the four URECA Deliverable workspaces and two
Resource categories the research-project contract names.

Put approved starting controls and source files in the same seed with a private initial-files
manifest:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --research-project example-project \
  --profile /path/to/approved-project-profile.md \
  --definition /path/to/approved-project-definition.yaml \
  --initial-files-manifest /path/to/intake/initial-files.json
```

The closed manifest schema and allowed destinations are in
[`docs/research-project-folder-contract.md`](research-project-folder-contract.md#seeding-a-research-project).
Keep the manifest beside its relative source paths, record every source's exact SHA-256 and choose
`utf8` only for strict text. The preview lists every derived directory and file without printing
contents. Review that list before applying; keep the unchanged manifest and sources available for
an interrupted `--apply --resume` so the plan digest can be reproduced.

## Audit

`audit --config academic-os.config.json` selects the configured active cohort: active-semester
Modules and active Research projects. Name both `--semester` and `--module` for an explicit
read-only Module, including a past Module used for acceptance evidence. Add `--migration` only when
that past Module should receive historical-migration interpretation; it never enrols or changes the
Module.

Name `--research-project example-project` instead for one explicit Research project. It is mutually
exclusive with the Module target and `--migration`. Mounted inventory is the default; add
`--inventory drive-api` only after configuring that project's exact folder ID.

Human output is the default. `--json` emits the versioned report used by automation. Both expose
the same findings, applicability, evidence and enforcement:

| Exit | Meaning |
|---:|---|
| 0 | Conformant or advisory-only |
| 1 | Contract deviation |
| 2 | Unsafe/incomplete inventory, configuration or operation |
| 3 | Human decision or manual review required |

Every successful target audit appends a complete private observation under `stateRoot`. Module
history remains at `observations/<sha256(module-root)>`; Research-project history uses the separate
`observations/research-projects/<sha256(project-root)>` namespace and a Research-specific target
schema. The report names the observation path, comparison, new/unchanged/resolved findings and any
corrupt, incompatible or interrupted-history diagnostics. Drive API observations retain their
provider provenance. A cohort isolates one target's operational failure and keeps every successful
report.

Reports and observations contain metadata and filenames, so do not commit them. Current mismatch
is a **deviation**. Only a change between compatible observations is **drift**. A historical
contract gap or contract-version upgrade is migration evidence, not permission to repair or change
the contract.

## Pinned refresh

A change to a Module-pinned file directly under `seed-templates/` leaves every Module's copy stale,
which audit reports as MF-AGENTS-004. `pinned refresh` is the Module repair that rule names, over the active cohort audit
already selects. It reads the templates from the checkout it runs in, so run it once the change is
merged: a module's agents follow the copy in their own `docs/`, and an amended procedure governs
nothing in the cohort until this has rewritten them.

Research-project shared controls live under `seed-templates/research-project/` and audit under
RP-AGENTS-004. Select one exact configured project; there is no all-project Research rewrite:

```bash
node dist/src/cli.js pinned refresh --config academic-os.config.json \
  --research-project example-project
```

That previews only the shared router, procedures and blank Markdown templates. It leaves project
context, registers, meeting prose, records, mathematics, preferences and locally adapted LaTeX
unchanged. Inactive projects permit preview only. Add `--apply` for an active project only after
reviewing every difference.

```bash
node dist/src/cli.js pinned refresh --config academic-os.config.json
```

That previews. It says, for every module and pinned document, whether the copy is current, stale or
missing, and for a stale one it names the first differing line — the same words the audit's own
finding uses. Read it before applying: a module's local edit to a pinned file is exactly what this
discards, and MF-AGENTS-004 is why that is right, but the preview is what stops it being silent.
Whatever a module needed to say belongs in `CONTEXT.md`, `docs/adr/`, the Profile, or the optional
module-owned teaching-preference overlay.

```bash
node dist/src/cli.js pinned refresh --config academic-os.config.json --apply
```

| Exit | Meaning |
|---:|---|
| 0 | Every pinned copy is current |
| 1 | A copy is stale or missing, and `--apply` would rewrite it |
| 2 | The run was refused, stopped part-way, or cohort selection or reading was incomplete |

Each write proves itself before it happens, under `docs/agents/safe-drive-testing.md`: the target
resolves inside its exact configured target root, it is an ordinary file rather than a symlink, it holds real bytes
rather than a dataless placeholder, and its checksum still matches what the preview read. A target
that disagrees refuses the **run**, not the one file, and the whole proving pass finishes before
anything is written. A copy that is there arrives through a temporary and one rename, so no reader
meets it half-written; one that is missing is created exclusively, so a name that filled in since
the preview is never clobbered. Before the first replacement, every existing original is copied
under `stateRoot/backups/pinned-documents/<run>/`, reread and checksum-verified.
The backup preserves raw bytes. Invalid UTF-8, a non-ordinary ancestor, a path outside the exact
configured target or a source change immediately before publication refuses the write.

Should a write still fail after earlier ones have landed — an unwritable folder, a full disk — the
run stops and reports `partially-rewritten`. Nothing can unwrite the copies already replaced, so the
journal is the record of exactly how far it got. Duplicate mappings and unreadable Modules appear
as `Unresolved`. Preview reports `incomplete` and still shows readable copies. Apply refuses the
whole cohort before any target, backup or journal write until every target resolves.

Every rewrite is journalled under `stateRoot` at `journals/pinned-documents/<run>.jsonl`, carrying
the checksum replaced, checksum written and backup path where an original existed. A target already
current writes no journal or backup.

## Curation register identity

A register line written before contract v4 is keyed by a Drive file ID and an md5. Contract-v4
identity is the **unnumbered source path** — the item's path inside its importer root with the `NN `
ordering stripped from every segment — and a **sha-256** the pass computes. A legacy line matches an
arrival walk on neither half, so the item reads as a fresh arrival every morning and is decided
again. `curation migrate` is the reviewed pass that finishes that migration once, over the same
active cohort audit already selects:

```bash
node dist/src/cli.js curation migrate --config academic-os.config.json
```

That previews. It says, per module, how many standing lines still carry legacy identity, what each
one becomes, and which ones it will not touch. Read it before applying — the register is history,
and what this appends to it is permanent.

```bash
node dist/src/cli.js curation migrate --config academic-os.config.json --apply
```

Applying **appends**: each migrated item gains a line carrying contract-v4 identity, the decision
and destination of the line it supersedes, and that line's identifier in `supersedes`. Nothing
already written is edited, so the register stays append-only history and a second run over it plans
nothing further — [`docs/adr/0019-…`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0019-register-identity-migrates-by-superseding-and-decides-nothing-else.md).

Identity moves forward only where the recorded checksum still matches the source bytes. Three kinds
of item are reported and deliberately left alone:

| Reported | The item | Who settles it |
|---|---|---|
| `changed` | Its source bytes differ from the checksum the standing line recorded | The curation walk, as an update arrival |
| `missing-source` | Nothing in the mirror answers to its unnumbered path | The curation walk, as a withdrawal |
| `unprovable` | Its standing line records no comparable checksum, or two files answer to its path | The Owner |

An item the walk has already withdrawn is closed and drops out of these counts altogether, legacy
lines and all — [`docs/adr/0020-…`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0020-a-source-that-has-left-the-mirror-is-withdrawn.md).

| Exit | Meaning |
|---:|---|
| 0 | Every line an arrival walk can meet carries contract-v4 identity |
| 1 | Legacy lines remain, and `--apply` would migrate them |
| 2 | The run was refused, stopped part-way, a module could not be read, or a register is malformed |
| 3 | Nothing left to migrate, and items only a decision or a walk can settle remain |

Sources are looked up by their unnumbered path rather than by the path the standing line recorded,
because that number is exactly what shifts when an importer renumbers a folder — an item filed under
`03` and now under `04` still migrates, and the new line records where it actually is.

Each write proves itself before it happens, under `docs/agents/safe-drive-testing.md`: the module is
materialized before any source is hashed, the register resolves inside its own module folder on the
Drive mount, it is an ordinary file, and its checksum still matches what the preview read — as does
every source the run is about to name. Anything that disagrees refuses the **run**, not the one
module, and the whole proving pass finishes before anything is written; the new contents arrive
through a temporary and one rename, so no reader meets the file half-written. Every append is
journalled under `stateRoot` at `journals/curation-identity/<run>.jsonl`, carrying the checksum
replaced and the checksum written.

## Curation register split sources

One source can be worked into several module artifacts — a combined document cut into a chapter
apiece — and MF-CURATION-005 is the one `rederived` line that records it. A register holding a
`curated` line per artifact instead reports a divergence every morning that nothing can settle.
`curation rederive` is the reviewed pass that corrects those registers, over the same active cohort
audit selects:

```bash
node dist/src/cli.js curation rederive --config academic-os.config.json
```

That previews. It names, per split source, which destinations become `derived`, which stay
`curated` because they hold the source's own bytes, and which the run could not read or could not
find — read it before applying, because the register is history and what this appends to it is
permanent.

```bash
node dist/src/cli.js curation rederive --config academic-os.config.json --apply
```

Applying **appends** one `rederived` line per corrected source, naming the derived artifacts and
carrying the superseded batch's identifier in `supersedes`. Nothing already written is edited, so a
second run plans nothing further — the item's standing batch is now the `rederived` line, and that
is not a split — [`docs/adr/0022-…`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0022-a-source-cut-into-many-artifacts-is-one-rederived-decision.md).

The correction is decided per destination and not per source, because a source cut into chapters is
often also placed whole. A destination whose bytes are the source's is a copy, and its `curated`
line stays standing beside the appended one. A destination the mount does not hold is named and left
out of `derived`, and a standing line whose own digest cannot be read costs only its own destination
— refusing the item over one bad character would leave the whole source reporting every morning.

Four kinds of source are reported and deliberately left alone:

| Reported | The source | Who settles it |
|---|---|---|
| `changed` | Its bytes differ from the sha-256 its standing lines recorded | The curation walk, as an update arrival |
| `legacy-identity` | Its standing batch is keyed by a Drive file ID | `curation migrate`, first |
| `missing-source` | Nothing in the mirror answers to its unnumbered path | The curation walk, as a withdrawal |
| `unprovable` | No standing line records a sha-256 this pass can compare | The Owner |

| Exit | Meaning |
|---:|---|
| 0 | No standing batch records one source as a curated line per artifact |
| 1 | Split sources remain, and `--apply` would correct them |
| 2 | The run was refused, stopped part-way, a module could not be read, or a register is malformed |
| 3 | Nothing left to correct, and sources only a decision or a walk can settle remain |

Each write proves itself before it happens, under `docs/agents/safe-drive-testing.md`: the module is
materialized before anything is hashed, the register resolves inside its own module folder on the
Drive mount, it is an ordinary file, and its checksum still matches what the preview read — as does
every source the run is about to name. Anything that disagrees refuses the **run**, not the one
module. Every append is journalled under `stateRoot` at
`journals/curation-rederivation/<run>.jsonl`, carrying the checksum replaced and the checksum
written.

## The importer's sync stamp

The importer rewrites its sync stamp on every run, so the walk decides the item again and, under
MF-CURATION-006, appends nothing — which is what makes movement in the morning report's `Superseded`
bucket mean a decision changed.

This rule lives in `seed-templates/docs/10 Curation Procedure.template.md`, so it governs nothing in
the cohort until **Pinned refresh** above has rewritten every module's copy. Run that once this is
merged:

```bash
node dist/src/cli.js pinned refresh --config academic-os.config.json --apply
```

Two things to know about what it changes:

- **The lines already written stay.** The register is append-only history, and the sync-stamp lines
  in it record what was decided on the days it was decided. Nothing rewrites them, and the standing
  line is the last one either way.
- **A module whose register carries a `rederived` precedent for the stamp stops following it.** A
  pass that once wrote the sync instant into the Module Profile set that precedent for every pass
  after it, and MF-PROFILE-002 is what it contradicts: the Profile cites `NTULearn/Last synced.md`
  rather than a day read out of it, because a day copied out is stale by the next sync. The rule
  displaces the precedent, which stops the daily Profile rewrite — but a Profile that already
  quotes a date still holds it, and putting that cell back to a citation is a module edit for a
  session with the Owner present.

## Transition a module to the current contract

A module folder whose Definition declares an earlier contract version audits as
`contract-version-upgrade`. That lag is the queue, and working through it is **transition**
(MF-TRANSITION-001) — the lighter path beside repair, one module at a time in an interactive
session:

1. Audit the module and read the difference between the current contract's structure and what the
   folder holds.
2. Draft where each module-local item the pinned files cannot keep is re-homed — organisational
   terms to the module `CONTEXT.md`, standing rules to a module ADR, module facts to the Profile.
3. Show the Owner the difference and the re-homing plan together; their yes on that module is the
   approval to apply it.
4. Apply under `docs/agents/safe-drive-testing.md`. Transition writes this repository's control
   files and moves documents; it reads academic contents and leaves them where they are, so it
   needs neither the recovery snapshot nor the Drive-ID inventory repair binds.
5. Move the Definition's `contract_version` last, once the structure it declares is there.

## Repair one historical module

Repair accepts a private, versioned plan whose digest binds the approved decisions, complete Drive
inventory, item IDs, capabilities, preconditions, ordered destinations and curation events. Keep
plans outside git. Direct repair covers legacy Module controls. A selected-record selector or
generated Module head blocks repair, including when its path holds a malformed entry. Use
`module inspect` to inspect the active controls. Preview re-inventories Drive and changes nothing:

```sh
node dist/src/cli.js repair --config academic-os.config.json \
  --plan /private/path/approved.repair-plan.json
```

Apply only after reviewing that exact plan. Before the first live operation, repair recursively
creates and verifies an ID-mapped Drive copy and a SHA-256 byte snapshot on the configured separate
volume. Before each new Drive recovery write, repair checks legacy authority, the mounted
Module root and the destination's exact folder ancestry under the configured recovery root.
Recovery and retirement destinations must stay outside the live Module. Before sending a
target write into the Module, repair checks its resolved
destination against fresh Drive inventory. The byte snapshot is made read-only and user-immutable
on macOS. An administrator can remove the immutable flag.

```sh
node dist/src/cli.js repair --config academic-os.config.json \
  --plan /private/path/approved.repair-plan.json --apply
```

Every operation is journalled before and after its Drive call. If interrupted, rerun without
`--resume`; the command reconciles operation tags and stable IDs, then reports whether continuation
is safe. Continue only from `safely-resumable`:

```sh
node dist/src/cli.js repair --config academic-os.config.json \
  --plan /private/path/approved.repair-plan.json --apply --resume
```

Repair creates folders/files, relocates existing IDs, or moves recovery-only originals into the
verified retirement root. It never calls permanent delete, moves content to Trash, overwrites a
destination, or uses a path as Drive mutation identity. Approved local-only Finder artifacts are
removed from the mount only after their device, inode, timestamp, size and SHA-256 match the plan
and their byte recovery verifies. A complete repair writes its curation events, re-inventories the
module and reruns contract conformance.

For the historical rollout, operate MH1100 first and CC0015 second. Do not begin the other fourteen
Y1S1/Y1S2 modules until both pilots have completed and passed a fresh migration audit. Google-native
files are recovered as recorded exports subject to Drive export limits; the additional Drive copy
is mutable and therefore is not itself immutable or WORM storage.

## Operate safely

- Preview is non-mutating; apply requires the explicit flag.
- Calendar setup preview never mutates Google; apply may create only missing secondary Owned
  calendars.
- Calendar refresh uses only read-only event authority and never mutates Google.
- Calendar propose uses only read-only authority and writes only private Proposal state.
- Tasks refresh is pull-only; the task operations are the one Tasks path that writes to Google, and
  they run in session under the interactive-write credential, never unattended.
- Audit has no repair path and no write-capable Drive API dependency.
- A contract change edits the applicable Module or Research-project folder contract; repair
  resolves only an approved deviation and cannot change either contract.
- Research-project seed is additive, exact-targeted and journalled under the same mounted-write
  proof as Module seed; it preserves every existing artifact and mount artifact.
- Transition brings one folder to the current contract version on the Owner's yes and leaves
  academic contents where they are.
- Curation migrate only appends to a register, and never decides an item whose source bytes have
  changed — that is an update arrival for the curation walk.
- Curation rederive only appends to a register, and moves no artifact: it corrects what a decision
  said, never where anything sits.
- A walk that re-reaches the decision already standing appends nothing, so movement in the morning
  report's `Superseded` bucket means a decision changed.
- Run `npm run check`, `npm run rule-coverage:check` and `npm run privacy:check` before publication.
- Follow `docs/agents/safe-drive-testing.md` before any Drive write or integration test.

## Retire converted Module YAML

Stage `academic-os module records retire-yaml --config <path> --semester <key> --module <code>
--backup-root <absolute-independent-directory> --stage --json`. Inspect the exact roles, source
hashes and immutable lineage. Apply the returned digest with the same arguments, replacing
`--stage` with `--apply --plan-sha256 <digest>`. The backup filesystem must differ from the Module
filesystem. Keep its originals and the mounted recovery paths named by the receipt. Repeat only
that exact plan after interruption. Reconcile changed paths or missing lineage before proceeding.
If a fresh staged plan finds every legacy path absent, apply reports `current` and creates no
recovery artifacts.
