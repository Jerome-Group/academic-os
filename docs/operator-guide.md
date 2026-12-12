# Operator guide

For LaunchAgents backed by designated external storage, follow the private policy, migration and
verification procedure in [`agents/operational-storage.md`](agents/operational-storage.md).

Run `bin/academic-os capabilities index --json` for supported commands, prerequisites and effects.

## Configure

Copy `academic-os.config.example.json` to the gitignored `academic-os.config.json`. Set the Drive
mount, a private state root outside both Drive and this repository, and the target mappings.
Active Research projects join cohort audit and Tasks refresh. The Morning routine covers Modules.
Set `seedTarget` for a Module seed. Select a Research-project seed by its CLI key. For optional
Drive API audit inventory, configure the exact folder IDs in `driveApi.moduleFolderIds` or
`driveApi.researchProjectFolderIds` and authorize application-default credentials for
`drive.metadata.readonly`.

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

A refresh token carries the scopes it was granted. Run the helper again to
change scopes. Provision apply, Tasks writes through the CLI and Operations,
and direct Tasks recovery use `tasks.credentials.interactiveWrite` in an
Owner-authorized session.

`textbooks catch-up` needs `textbooks.shelfRoot` — the Textbook shelf relative to the Drive mount,
beside the semester roots, and the configured private `stateRoot` outside Drive. It needs no
credentials. Actual appends need `cc` plus native exclusive rename, atomic exchange and directory
sync support on Darwin or Linux. Preview and no-op runs need no compiler. Apply retains index
captures on the Shelf and durable run intent in private state.

`routine morning` uses `routine.codexPath` for Module passes and `routine.ghPath`
for repository repair. Set both to absolute executable paths. The LaunchAgent
starts with a minimal `PATH`. Locate the current Codex executable with
`command -v codex`, resolve any symlink, and run the configured executable
with `--version` before installation. The routine uses the Tasks scheduled-read
credential. Repository repair uses the login reported by `gh auth status`
for the configured GitHub CLI. Set `routine.moduleConcurrency` to control how many Module sessions
share the host and provider limits.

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

Both relative NTULearn config filenames and course destinations resolve against `--ntulearn-root`.
The command reads the supplied JSON and mounted filesystem metadata. It requires an existing
private `stateRoot` and fully validated Module Definitions. The exact declared importer root can
have a configured route before its directory exists. A symlinked or non-directory root cannot
certify coverage. Routes into a subdirectory or curated folder are mismatches. NTULearn validates all courses before selecting any, so past and future routes
still count for collisions.

Add `--json` for indexed course observations, coverage and suggested remedies. Exit 0 means every
safe declared root in a resolved, nonempty cohort has exactly one covering route and no findings.
Exit 1 means actionable findings with complete evidence. Exit 2 means unobserved or invalid
input. Preserve known findings when investigating incomplete evidence. Match course identity
separately before syncing. Preflight observes destinations without credentials, provider calls or
writes. It supplies no evidence of site-to-Module identity or live sync safety.

## Import status

Check the active Module cohort without starting a sync or reading private importer State:

```sh
node dist/src/cli.js imports status --config academic-os.config.json
node dist/src/cli.js imports status --config academic-os.config.json --max-age-hours 48 --json
```

The command reads each Definition-declared root's `Sync status.json`. Use the report to decide
what to investigate. The [receipt contract](import-status-contract.md) defines freshness, exit
codes, provider limits and rollout.

| Result | Action |
| --- | --- |
| `current` | The latest attempt completed within the selected freshness window; inspect its counts as needed |
| `stale` | Check the existing sync schedule or arrange an Owner-run sync |
| `running` | Check whether the attempt is still active; a stopped process can leave this status behind |
| `partial` | Review failed publication counts or unread categories in the importer's own report |
| `failed` | Inspect the importer's local run report before retrying |
| `missing` | Deploy the receipt-producing NTULearn version and let the next normal sync publish evidence |
| `invalid` | Resolve the reported file/control/version/clock problem; no successful fallback was inferred |

Run the Module's Curation route for source-by-source review.

## Offering readiness

```sh
node dist/src/cli.js offering readiness --config academic-os.config.json
node dist/src/cli.js offering readiness --config academic-os.config.json --max-age-hours 48 --json
```

The report uses local controls, import receipts, ordered Source Map material and recorded
Task-list binding. Exit 0 means `ready`, 1 means `attention`, and 2 means `unobserved` or invalid
input. Unobserved evidence takes precedence over attention. `--max-age-hours` applies only to
import receipts. A validated local binding supplies no live Google or Task freshness evidence.
Check destinations independently with [preflight](#import-destination-preflight). Review suggested
commands before running them.

## Learning materials

```sh
node dist/src/cli.js learning materials --config academic-os.config.json
node dist/src/cli.js learning materials --config academic-os.config.json --json
```

Exit 0 means at least one Module was examined and all assessed material is available. Exit 1 means
gaps. Exit 2 means invalid or incomplete evidence, including an empty active Module cohort.
Partial inventory reports an unseen path as `unavailable`. Use the Source Map and Curation routes
to resolve gaps. File availability measures neither correctness nor learning completion.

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

Keep the workspace, provider responses, credentials and configuration outside git.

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
output. Rerun Refresh after fixing provider access before using the mirror for Promotion.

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

A seeded register without a list ID is ready for provisioning. Apply preserves its existing rows.
Once bound, the ID remains the list identity through retitles. Resolve duplicate titles in Google.
A missing bound list requires reconciliation before provisioning.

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

Refresh uses scheduled-read credentials. It mirrors provider changes and preserves local
provenance and unpublished rows without `task_id`. Deletion becomes `cancelled` only for a task
already observed in a previous pull.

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

The server binds to the mini's Tailnet addresses on port `8765` and serves MCP over Streamable
HTTP at `/mcp`. Tailnet reachability grants access. For clients, follow
[the second-machine checklist](machine-setup.md#the-second-machine-checklist). Use `tools/list` to
inspect the live schema. Research create accepts `claim`, `meeting` and `deliverable` provenance.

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

For an authorized live write check, create a test Task through MCP and read back the exact returned
ID and local provenance. Confirm the Task in Google Tasks.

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

The sweep writes `stateRoot/textbooks/shelf-review.yaml` and preserves any existing review sheet.
Resolve every `SETTLE` entry before migration.

Settle the sheet. Leave `rename` blank to keep the filename. Choose a unique permanent `key` before
any chapter name cites it. Record `division` when known. The first chapter cut waits for that value.
Keep the review sheet in private state.

Preview the settled sheet:

```sh
node dist/src/cli.js textbooks migrate --config academic-os.config.json
```

If the shelf changed since sweep, preserve the existing review under a separate private name.
Rerun sweep and settle the new sheet before applying.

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

See the [Textbook library contract](module-folder-contract.md#the-textbook-library) for naming,
Book keys and `division`. Invalid names, occupied keys and duplicate bytes park without blocking
valid appends. A renamed indexed book appears as a duplicate. Store books directly on the Shelf.
Subdirectories, dot-files and the mount's `Icon\r` are ignored.

A book the index already names by filename is left unread, which is what keeps a run from pulling
the whole shelf down the Drive mount. Replacing a copy in place under its old name therefore leaves
its entry and its old checksum standing; the disagreement surfaces at the next cut from that book,
where the Textbook procedure verifies the checksum before it cuts.

## Morning routine

A manual run starts actual Maintenance sessions for active Modules, including when no new material
arrived, and performs permitted writes.

```sh
node dist/src/cli.js routine morning --config academic-os.config.json
```

The prelude checks [importer receipts](import-status-contract.md#interpretation), runs Shelf catch-up
and pulls Task registers. Non-current receipts defer withdrawals. Each Module then runs its own Maintenance route. Sessions have no
elapsed-time limit. After interruption, check the recorded process and detached sessions before
removing the exact private `routine/run.lock`. Same-day reruns retain distinct attempts.

When a valid first pass leaves only safely repairable deterministic findings, the controller can
give it one fresh correction attempt before writing the private report. Both attempts preserve separate artifacts. Invalid journals, importer/preflight
failures, unreadable results and Owner parks suppress this automatic retry. Earlier completed work
is retained in the final report; only verified resolution removes the earlier audit failures.

Each session receives a private work order with the before-audit, importer observations and learning
material gaps. See the [Module maintenance contract](module-folder-contract.md#daily-module-maintenance)
for domain coverage.

The Maintenance route permits source-backed upkeep of mutable controls and references, existing
precedented curation, and harmless missing empty directories already approved by the Definition.
The mounted-write checks in `docs/agents/safe-drive-testing.md` still apply. Structural decisions,
pinned changes, destructive corrections, annotated work, academic authoring and external Task or
Calendar writes stay with their existing Owner-led routes. After the session, a fresh audit exposes
residual deterministic failures and regressions even if the model reports success. This does not
prove the semantic correctness of every edit; parked questions still require review.

The private report records the requested model, effort and sandbox. The routine runs bounded repository repair
and retains ordinary sessions for seven days and reports for thirty. Repository repair and legacy
weekly recovery evidence stay outside the purge roots.

### What lands where

Under `stateRoot`, both named by the offering's calendar day:

- `routine/reports/<date>.md` records prelude results, Module outcomes, nine-domain coverage and
  failures observed by the controller.
- `routine/sessions/<date>/<module>/attempt-*/` stores the work order, before/after audits,
  `result.json`, `validated-outcome.json`, `session.log`, `original-controls/` and `write-journal/`.
  Keep these private when retaining an attempt for recovery.

The fixed `write-journal/operations.jsonl` records paired intent/result entries for mounted writes.
The controller checks its schema, paired operations and coverage of reported or observed changes;
missing, malformed, refused or failed evidence remains visible. This checks the record and its
observed correspondence, not the truth of every proof the model supplies.

### Scheduled repository repair

Discover `routine repository-repair` and `routine repository-status` through the capability index.
The [scheduled maintenance procedure](agents/weekly-maintenance.md) owns weekly operation and
recovery of historical publications. A failed-run notification carries no approval.

Module coverage still requires each domain exactly once with nonempty evidence. Quiet means
`checked`, `maintained` or `not-applicable`, with no parks, failures or awaiting evidence. A narrow
recovery cannot clear a broader scope.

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

The job runs at 06:00, or once on wake after a missed interval. Time powered off or logged out is
not made up. Inspect the dated private report for its outcome.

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

Select a configured Research project explicitly by stable key:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --research-project example-project \
  --profile /path/to/approved-project-profile.md \
  --definition /path/to/approved-project-definition.yaml
```

Use the same preview and apply/resume procedure. The [Research-project contract](research-project-folder-contract.md#seeding-a-research-project)
owns the seed layout and allowed intake.

Put approved starting controls and source files in the same seed with a private initial-files
manifest:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --research-project example-project \
  --profile /path/to/approved-project-profile.md \
  --definition /path/to/approved-project-definition.yaml \
  --initial-files-manifest /path/to/intake/initial-files.json
```

Keep the manifest beside its relative source paths, record every source's exact SHA-256 and choose
`utf8` only for strict text. The preview lists every derived directory and file without printing
contents. Review that list before applying; keep the unchanged manifest and sources available for
an interrupted `--apply --resume` so the plan digest can be reproduced.

## Audit

Audit the configured active cohort or one explicit target. Add `--migration` to assess a past
Module against historical migration rules.

```sh
node dist/src/cli.js audit --config academic-os.config.json
node dist/src/cli.js audit --config academic-os.config.json --semester Y2S2 --module MH2200
node dist/src/cli.js audit --config academic-os.config.json --research-project example-project
```

Mounted inventory is the default. For one explicit target, add `--inventory drive-api` after
configuring its exact folder ID.

Human output is the default. `--json` emits the versioned report used by automation. Both expose
the same findings, applicability, evidence and enforcement:

| Exit | Meaning |
|---:|---|
| 0 | Conformant or advisory-only |
| 1 | Contract deviation |
| 2 | Unsafe/incomplete inventory, configuration or operation |
| 3 | Human decision or manual review required |

Successful audits append private observations under `stateRoot/observations/`. Research observations
use `observations/research-projects/`. Keep reports private. Current mismatch is a **deviation**.
A change between compatible observations is **drift**. A historical gap requires a reviewed
transition or repair decision before writes.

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

Follow the [mounted-write procedure](agents/safe-drive-testing.md#prove-a-mounted-write-before-it-happens).
An unresolved target blocks the full apply. For a `partially-rewritten` run, read the exact
completed writes in `stateRoot/journals/pinned-documents/<run>.jsonl` and retain the verified
originals under `stateRoot/backups/pinned-documents/<run>/`.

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

Follow the [mounted-write procedure](agents/safe-drive-testing.md#prove-a-mounted-write-before-it-happens).
After interruption, inspect `stateRoot/journals/curation-identity/<run>.jsonl` before retrying.
The journal records the old and new register checksums.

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

Follow the [mounted-write procedure](agents/safe-drive-testing.md#prove-a-mounted-write-before-it-happens).
After interruption, inspect `stateRoot/journals/curation-rederivation/<run>.jsonl` before retrying.

## The importer's sync stamp

The importer rewrites its sync stamp on every run, so the walk decides the item again and, under
MF-CURATION-006, appends nothing — which is what makes movement in the morning report's `Superseded`
bucket mean a decision changed.

This rule lives in `seed-templates/docs/10 Curation Procedure.template.md`.
Use [Pinned refresh](#pinned-refresh) for a Module whose selected procedure
still needs the change.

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

Google-native files are recovered as recorded exports subject to Drive export
limits. The ID-mapped Drive recovery copy remains mutable. The separate byte
snapshot supplies the read-only recovery record.

## Operate safely

- Preview leaves the named live target unchanged. Some previews retain a private plan, report or
  Proposal. Review it before applying the exact operation.
- Follow [Drive safety](agents/safe-drive-testing.md) before any Drive write or integration test.
- Use the [publication skill](../.agents/skills/repository-publication-boundary/SKILL.md) before
  publishing potentially private material.

## Retire converted Module YAML

Stage `academic-os module records retire-yaml --config <path> --semester <key> --module <code>
--backup-root <absolute-independent-directory> --stage --json`. Inspect the exact roles, source
hashes and immutable lineage. Apply the returned digest with the same arguments, replacing
`--stage` with `--apply --plan-sha256 <digest>`. The backup filesystem must differ from the Module
filesystem. Keep its originals and the mounted recovery paths named by the receipt. Repeat only
that exact plan after interruption. Reconcile changed paths or missing lineage before proceeding.
If a fresh staged plan finds every legacy path absent, apply reports `current` and creates no
recovery artifacts.
