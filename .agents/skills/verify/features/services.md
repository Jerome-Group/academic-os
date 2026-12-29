# Tasks, Calendar and Operations

Use the index's Tasks, Calendar, Operations, and schedule actions. Choose an exact
Module or Research-project target for configured Tasks. Read the
[Calendar operator procedure](../../../../docs/operator-guide.md#availability-and-recovery-limits)
and [Task recovery procedure](../../../../docs/task-recovery.md) before recovery.

## Drive

Check the morning launcher receipt alongside the private morning report.
An access wait and a failed launch both retain exit 2. Confirm the current
child reported a wait before treating that exit as pending site access.

Follow the parent skill's launch and doctor steps. Use synthetic provider state and
temporary launchd homes. The default HTTP fixture uses IPv4 and IPv6 loopback TCP.

```sh
bin/academic-os capabilities index --action 'tasks provision' --json
bin/academic-os capabilities verify --workflow services --json --log "$aos_proof/services.json"
```

In the known TCP-denying repository sandbox, set
`ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT=unix`. If that sandbox also denies Unix
listeners, use `stream` for the listener-free HTTP parser and handler fixture.
Record the transport exercised. Use the default transport on a normal host.

## Evidence

Inspect the state-refresh job and its per-reader status. It must select only
active Calendar and Tasks work. Calendar failure must still allow Tasks to run.
For lock recovery, require the exact live owner to keep the job idle and retain
evidence for a recycled PID or legacy lock. After building, run
`node --test dist/test/routine/morning-routine-launchd-runner.test.js` to verify
timeout reporting, retention of the last successful timestamp and process cleanup.

In Calendar promotion, interrupt a DELETE after the provider accepts it. Retry the
same admitted ID and check for one DELETE, one completion receipt, and the exact
refreshed tombstone. Check that a final external edit blocks publication. Re-preview
a rejected first write after review context changes and verify the retired and
replacement IDs. Change review evidence again and confirm the superseded approval
cannot publish. Confirm an evicted initial ID cannot publish re-previewed intent.
Retry the receipt-backed ID after a different preview. Confirm that an indeterminate
first write stays fenced. Retry a
completed schema-v2 series cancellation with an exact tombstone and no live series
members. A member arriving during final Refresh must block completion.

Verify provisioning usage matches the parser and advertises the exact target and the
paired recovery flags under `--apply`. Check provider and local readback. Failed recovery
capture must leave provider Tasks unchanged. Inspect the refresh receipt and verify recovery after a missing or
damaged snapshot. Check that direct Tasks calls reject a plan argument and that the exact-plan
route refuses a new Module completion while allowing a previously sent completion to reconcile
without another provider write. Replay a lost POST through the original direct
create with exact owner evidence. Verify the original Task ID, one POST across
all attempts, and pending native timing. A timed exact-plan continuation change
must refuse before provider mutation. In the configured register fixtures, select an
exact `task_id` on the second provider page for each target kind. Verify its
reported row, full counts, freshness receipt and retained full snapshot. An
unavailable provider must still read stale.

For covered changes, follow the matching formal skill.
[Task recovery](../../tasks-recovery/SKILL.md) ·
[Calendar promotion](../../calendar-promotion/SKILL.md) ·
[Operations dispatch](../../operations-dispatch/SKILL.md) ·
[LaunchAgent replacement](../../launchd-installation/SKILL.md)

## Finish

Check discovery and replay on the shipped entry points. Use the [Finish model
and controls](../../academic-finish/SKILL.md) for the protected proof and its
`protected_runtime` cases in `repo-schema.json` for the selected witness tests.

```sh
bin/academic-os finish --schema --action commit
bin/academic-os finish --schema
node --test dist/test/operations/finish-tool.test.js dist/test/skills/finish-boundary.test.js
node --test dist/test/skills/finish-attempt.test.js dist/test/skills/finish-local-effort.test.js dist/test/finish/records.test.js
node --test --test-name-pattern='configured inspect|unsupported ledger' dist/test/finish/configured.test.js
```

For the installed effort helper, require matching effort and provenance from
reviewed local ordinals and the complete turn projection. Verify that a pause
separates work, an active closeout cannot claim its own duration, and unsafe or
changed transcripts release no excerpts or result. Check multipart previews,
strict UTF-8, and matching projections for indexed compressed rollouts when the
host provides a trusted decoder. A partial local file with inherited history
must refer the operator to the complete thread. Run the [history lookup](../native-evaluation.md#review-learning-history)
against the copied fixture. Check scope path components, archived and compressed
locations, and missing or mismatched paths. For `--compact` require complete scope
counts and separate root and companion candidates. Include a user companion
with an absent parent, attached and background editor rows, unknown origins and
an older index without origin fields. Confirm workspace identity separately.
Compare emitted bytes with positional inventory. Check a closed,
checkpointed index and refusal for an incomplete pending WAL. Page the
projection for the missing archived root and check order, omissions and equal
database bytes. Refuse another workspace with the same scope, linked paths,
delegation, available rollouts and unsupported projection storage.

Send `{"action":"schema","for":"commit"}` as `request_json` through Operations.
Compare the scoped schema with the CLI. Require the compact full schema to
compile with strict draft-7 validation and expand to the `--schema --inline`
document. Check malformed requests report only known field paths, without input
values or private keys.
For a reused questions name, require separate Task histories for the two editions,
unchanged record bytes, the exact move on inspection and refusal on a stale digest.
The startup case drives the same scoped inspect through the CLI with `--start`
and Operations with `workspace_context: "start"`. Require the same exact Task and
receipts, stock excerpts from exact templates, and the original mounted record.
Check that control drift and local preferences return the full procedure and that
linked control content stays excluded. Run the copied startup helper from a
separate client mount. Require the canonical inspection on both surfaces with
no client path in the request. Change only the client Definition bytes and
require both surfaces to refuse before returning Task or record observations.
Repeat the same inspect without startup. Require the same observations and
digest check without returning the controls. Refuse linked client Definitions,
selectors without an exact cursor and selectors on write or resume requests.
Run copied `scripts/configured.sh start`, `commit` and `verify` for
both scopes from a separate working directory with an explicit executable.
Require the displayed controls to match the private startup report, including
the full customized text, and refuse an occupied output. Run both checked
[reviewed inputs](../../../../skills/finish/references/routine.md#commit) through
the composer. Check two measured spells, the Research Source ID and inspected
walkthrough pair, and both open Task links.

Replay the commit across CLI and Operations. Derive the inspect request
from the receipt and match the initial Definition-bound selection plus its
session ID. Check the saved digest, split effort and unchanged open Task
register. Refuse extra request arguments, stale output files, a mismatched
session or work cursor, and changed publication bytes. Require compose refusal on a
stale Definition, prior record or citation, missing, linked or traversing
evidence paths, and duplicate input keys.

The same fixture drives `bin/academic-os finish --config … --request … --json`
and Operations `tools/call` with `academic_finish`. Inspect the isolated target
without Tasks credentials. Hide the record directory, require the CLI to exit 2,
and discover one prepared receipt. Require the same pending result through
Operations. Check that Finish leaves the missing path and prior history
untouched. Refuse a link at the canonical path, then restore the real directory.
Repair the source and resume the original digest across both entry points.
Require one exact record digest and no duplicate record, plus refusal of changed intent, duplicate keys,
oversized input and extra fields. Read the mounted file and both envelopes.
In the split closeout fixture, an open same-title Task cannot stand in for the
selected ID when its row is completed. Restore the exact open row and require
both effort intervals and their evidence basis in the mounted Markdown. Check
for the exact association, unchanged register bytes, no Task settlement or
clock, absent plan and zero planned minutes, and identical record replay after a later register edit.
Pass the copied placement helper's approved 25-hour plan to configured Finish.
Require both native prepares and unchanged Task statuses. Check that adjacent
measured pieces of a new supported overnight span prepare as one slot. Shorten
the end of an established adjacent actual split until the merged span fits the
editor. Require both original Task identities, both native bindings and
witnesses, the corrected measured total, and zero provider writes on replay.
Forecast through both entry points. Check that a configured forecast agrees
with the eventual default plan, merges global prepared holds without disclosing
other target identities, and leaves the ledger and register bytes unchanged.

Use the configured inspect cases in `dist/test/finish/configured.test.js` to check
continuation across receipt pages, older meetings, and past offerings. Require date
ordering after a historical append, an ambiguity observation for unordered same-day
records, and no latest cursor after removing or changing an off-page winner.
Continue the same lecture without a clock using the copied composer. Check that
CLI and Operations return the new next step, retain unknown effort and reuse
the same request. Change an earlier linked record, fork the chain or overlap
measured study. Each must prevent selection by the link. Restore
its exact bytes and require the original cursor to return. Replay an area with byte-identical copies and distinct
same-number scopes. Verify that a numeric replacement follows the exact issued paper even when comparison sources appear first, leaves the
other paper and its Task evidence available, and reports ambiguous matching predecessors.
Append above all observed numbers through the CLI, then reinspect and replay the exact digest.
Inspect with a known
`taskId` beyond the first Task page through both CLI and Operations. Confirm
that the full Task count and pending receipts survive and that drift on another
Task still marks the register stale.

The copied attempt helper checks an exact basename beyond the discovery cap and
uses a new process to resume after an interrupted link while preserving the inbox
original. Record tests reject cross-paper artifacts and nearby tutorial names,
accept an exact issued assignment, and verify numbering against older records.
The Finish exercise-set CLI test cites the declared unit’s lecture alongside the
issued questions. It rejects out-of-scope sources and a marking guide alone,
then checks exact supersession and allocated replay.
The scoped cursor follows the last measured spell across a split and reads an
owner correction that supersedes a Finish record. Configured Research resumes past
blank, null and `none` replacement markers but rejects a list containing null.

Replay an authorized administrative retirement and already-completed
correction through configured Finish. Require exact status-only provider
payload, one append per intent, unchanged original bytes and completion
timestamp, no duration, and zero academic credit from ambiguous legacy
records or Task status. Refuse a missing owner reference, wrong mode and
wrong predecessor digest.

Run the configured Final Review case and the Operations final-study fixture to
check the same paper and Task rules on both paths. The Operations fixture
resolves both possible single-year conventions and underscore-delimited ranges
from the exact Source Map entry. It refuses duplicate and conflicting
declarations and tests title collisions and exact path selection.
Replay a numeric successor that lacks the exact review paper or mode. Require
an ambiguity observation in Finish inspect and an ambiguity refusal before Task
writes in Final Study. Verify unrelated scopes and a bound correction still read.
Reject planned timing on completion and actual timing on a switch before
refreshing the register or calling the provider.
An intervening assessment edit must survive with zero provider writes. An exact
completed review record can bind a legacy Task without assessment provenance.
After witnessing its timing, replay must preserve the original completion
timestamp and receipt.
Conflicting provenance must refuse. Timing-only Module and Research changes
must retain the requested plan with zero provider writes.
For witnessed exact-plan replay, change an unrelated provider Task and require
the witness to remain intact while the report marks the register stale. After
reconciling the mirror, replay must apply with one list walk per replay and zero
provider writes. Invalid configuration or Definition must surface before any
provider request.

```sh
node --test --test-name-pattern='configured Final Attempt binds|configured Finish retires exact|replays an untyped pre-upgrade|configured Finish completes only|witnessed exact-plan replay|configured inspect resolves legacy number collisions|configured Research closes' dist/test/finish/configured.test.js
node --test --test-name-pattern='pre-write configuration' dist/test/cli/tasks-apply-plan-cli.test.js
node --test dist/test/operations/final-study-tool.test.js
node --test dist/test/tasks/task-operation-journal-file.test.js
node --test --test-name-pattern='fresh Finish .*prepared|configured split continuation completion|timing-only Task changes' dist/test/operations/configured-direct-task-recovery.test.js
```

The source reservation control checks reuse within one journal owner, republication
after deletion or same-byte replacement, and refusal without phase advancement
when the reservation becomes invalid.
The configured Finish fixtures cover Task readback interruption, immutable
prepared snapshots, lost create replies and repeat requests. Verify the send
count, original Task ID and completion timestamp, exact Task Register and
persisted receipt. The record and verified Task effect can settle while native
timing remains pending. Interrupt a direct completion before its first Finish
receipt, then inspect and resume from a fresh client. Check the original
completion timestamp, both measured spells, and one provider status write.
Repeat with an already-completed Task and a date-only reschedule, interrupting
the exact GET and verified journal publication respectively. Require the retained
actual or plan, zero provider writes, and retirement of the handle on receipt
publication. Interrupt an edit requiring a first send and require explicit Finish
resume to refuse it. Check that a split continuation keeps only the parent
timing receipt. For a lost create, reject wrong digests and preimage IDs before
accepting exact Owner evidence. Check that an incorrect witness leaves timing pending or conflicted,
manual drift requires exact approval, and a split closeout needs every slot
with one effort receipt. Recheck the mounted parent bytes before each new
continuation send. For an actual shorter than the plan, park any surplus
allocated occurrence. Verify recovery, canceled rows or separate native releases
for the original and restored Task, preserved completion and historical witness,
and no repeated create send. Change the provider version of an off-page surplus
and check the pending receipt, count and next page using one list observation.
Disconnect the provider and check that local receipts, the record cursor and
register observations survive, with surplus verification explicitly pending.
Use the copied lecture example to check that a partial lecture requires covered
sources and the matching walkthrough TeX and inspected PDF, or an explicit
walkthrough blocker. Keep the tutorial attempt and feedback separate.
In an isolated Module, finish part of a lecture, continue that topic and retry.
Check the live template, the two covered spans, the earlier pair's unchanged
hashes, the latest record's current pair and no new files on retry.
The copied skill fixture parses its
shipped examples and executes its effort helper. Require discovery of the
local closeout reference, which binds publication, native witness and unknown
send recovery to the existing local journal. The copied skill fixture checks
instruction discovery and offline execution. It does not observe a live local
journal or editor.

Use synthetic provider and native attestations in these fixtures. For a live
timing claim, set and reread both native start and end through computer use
in signed-in Chrome on the originating machine first. Verify the Mini fallback
when that editor is unavailable. Use one journal and the original Task ID. After
an uncertain save, reread both endpoints before editing. Preserve completion status,
manual edits, and split sessions. A provider date or fixture attestation supplies no live
clock evidence.

## Configured client readback (live host)

Use one authorized target. A register read can refresh private local state and retain
recovery history. Verify the external mount and backing before resident service recovery.
[Operational storage](../../../../docs/agents/operational-storage.md)

1. Inspect the installed caller's registration and advertised tool schema privately.
   For Codex, use `codex mcp get academic-os --json`. Initialize the installed
   app-server protocol, create an ephemeral project thread, and use
   `mcpServer/tool/call` with that thread, server, tool, and arguments.
2. Health-check the service. Call `research_tasks_read_register` with the exact
   `research_project` identity, or `tasks_read_register` with the configured
   `semester` and `module`. Check Tailnet reachability and the scheduled Google
   reader separately. Module pulls use the direct JSON Task Register. Research
   uses its own project records.
3. Read the envelope and JSON in `content`. Require no protocol error, `isError: false`,
   `outcome: "read"`, and `register.freshness: "fresh"`. Retain the observed row count
   and date. HTTP 200 can carry a tool failure.
4. On failure, record transport, authentication, target, or provider-refresh evidence.
   Recheck health and repeat the same scoped read after recovery. Close the owned
   session. Report separately if only a direct server probe ran.

Keep account details, endpoint, private target, and Task content private. Retain the
route, deployed revision when available, freshness, and recovery observation.
This evidence applies to the exact caller, target, and observation time.

## Gotchas

Synthetic Google and scheduler fixtures prove local behavior. Interactive
`credentials authorize` and `calendar local setup` require the Owner's session.
Test the resident service, launchd, Tailnet, and scheduled PATH
on their installed hosts when applicable. Use separately scoped targets and cleanup
for any live provider write. Google allows races between observation and mutation.
[Calendar refresh snapshot procedure](../../../../docs/operator-guide.md#calendar-refresh)
