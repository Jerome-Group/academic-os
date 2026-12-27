# Task recovery

Use this procedure for a lost Task, a previous version, an interrupted restore or uncertain backup coverage. The live register and private history answer different questions: refresh answers what exists now; a snapshot preserves what was observed before a change.

## Inspect coverage

Configured direct MCP writes save the prior provider list and local register before
sending. A failed capture parks the request before it reaches Google. Ordinary
Module and Research-project register reads also capture history before publishing
their refreshed registers. Current direct writes link before and after
snapshots to the exact operation journal by operation ID and plan digest.
Read that journal to verify the outcome. Ordinary refreshes and older direct
snapshots can lack an operation link.

A successful pull names its recovery snapshot in the private refresh receipt.
On an unchanged pull the provider list, target, config and register generation
must match. The store checks the selected snapshot's checksum, age and identity
and compares the observed Tasks. The register is read back even if no write
was needed. An expired or missing snapshot triggers a full capture. A damaged
selected snapshot leaves the pull stale. New captures check all snapshots and
read a stable operation history. Provider writes always require capture.

Register publication and receipt publication share the target's private receipt
owner. A superseded observation or a busy owner leaves that register untouched.
Retry a stale pull after the other refresh has finished.

Read the configured target's history with `tasks recovery --config <private-config> --target <configured-key> --json`. Read an exact historical version with `--snapshot <snapshot-id>` and keep that content private. The report also exposes current lifecycle revision and the last refresh receipt; obtain a fresh provider token through the ordinary register refresh before planning a restore.

Check the selected version's capture time, target/list, exact original Task ID, provider status, local provenance and source occurrence. A snapshot's `live` rows are historical provider observations; its `register` is the local state observed before publication and can be stale. An ID absent from historical provider rows has no proved provider recovery state. A deleted provider row or a register-only title cannot prove what should be recreated. Expired snapshots report unavailable; do not substitute a title match.

Coverage begins with successful installed captures. Changes made between refreshes may never have been observed. Coverage records the canonical planning timezone as `Asia/Singapore` independently of any observed interface zone. Snapshots carry no native start, end, duration or timezone. A Calendar projection ID does not identify a native Task. A cross-surface clock disagreement remains unresolved even after one UI surface persists its edit after reload. Preserve the surfaces, exact identities and observation times; verify the native editor before any timing reconstruction. When the host system zone differs from Calendar, use the Calendar-side Task editor and read back in the intended IANA timezone. Record both observed zones; shifting the actual Task to compensate would corrupt its schedule.

## Review one restore

Create a private `task-restore/1` JSON plan naming one snapshot, original Task ID and stable source occurrence. Use the strict schema exposed by `src/tasks/task-restore-types.ts`. Bind the current full-list `expectedSnapshot`, `expectedLifecycleRevision`, exact target/list, stable operation ID, policy version and the Owner's exact approval reference. The scheduling field acknowledges that the original clock is unavailable. A verified historical do-date is retained for native placement of the recreated Task. A conflicting or unusable date, deadline, notes, hierarchy or external assignment blocks restore.

Run `tasks restore --config <private-config> --plan <private-plan> --json` to preview. Completion means a fresh provider/lifecycle preflight returned `preview`; inspection of a JSON file alone is insufficient. Review the proposed original-to-new identity boundary and limitations with the Owner before applying the exact plan with `--apply`. This procedure supplies no standing authority to recreate real academic work.

Owner-dismissed occurrences stay dismissed. Completed historical work is recreated completed; open history cannot reopen a terminal completion. A still-existing original, live verified alias or possible duplicate returns a conflict. Resolve changed/manual state with a new reviewed plan; the executor does not choose another Task or overwrite one.

## Reconcile interruption

Retry the same operation ID and identical plan. For direct Task calls, retain the exact
arguments, including the occurrence ID and timing when present. If the provider effect was
recorded before interruption and Finish inspection has no timing receipt, retry that original
call to resume timing. A known new ID is read back and reconciled into lifecycle evidence and the register without another create. An unknown creation outcome remains `uncertain`; preserve its source claim, receipt and retained snapshot. Reobserve exact identities and resolve the original operation before another plan. A new operation ID is not a retry strategy.

After a provider recreation, read the register and receipt to confirm the new ID, status,
provenance and original cancelled history. A restored open Task with an observed historical
do-date stays pending until its new placement is saved and both endpoints are read back through
the [native clock procedure](../skills/finish/references/native-task-clock.md). Keep the original
do-date. For completed work, leave actual timing pending unless independently evidenced and
authorized for that exact work. Google assigns a new ID, with its own completion timestamp when
applicable. Preserve the historical snapshot as evidence of the original object.

## Storage and rollout

History lives under the configured private state root in `task-recovery`; restore-prefixed receipts and permanent duplicate claims live beside ordinary operation journals in `task-operations`. Default history retention is 90 days, 512 snapshots and 64 MiB globally. Unresolved sends hold durable references. Partial captures and interrupted pins require exact owned evidence review; they are never restorable versions or a reason to delete unrelated state. A failed capture leaves the target stale or the write unsent. Capacity pressure or unsafe files fail closed. Original `task-register-backups` and existing journals are separate evidence and are not silently purged by this policy.

Install only from a clean reviewed revision after the existing morning routine is idle. Retain the current source hash, built artifacts, original plist bytes and process/job status. Temporarily coordinate the existing services using the documented maintenance window, build once, reload the same Operations service and restore the unchanged refresh plist. Confirm the protocol catalog, source/build hashes, job cadence and all target capture/refresh receipts. A read-only provider refresh can establish initial coverage; synthetic restore acceptance supplies no authority for live deletion or recreation tests.

Rollback reinstalls the retained source/build and identical services without removing new recovery history, restore claims or lifecycle mappings. Preserve current provider state and private journals.

The [Google Tasks resource](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks) exposes a date but no scheduling time. [Task insertion](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/insert) creates a new Task and cannot recreate Docs/Chat assignments. Recovery captures retain assignment identities, HTTPS source links on Google assignment surfaces, and provider deadlines. Links with access parameters and unknown assignment fields such as Drive resource keys are omitted. The restore adapter refuses assignments and deadlines.

## Interrupted register write

Stop the affected writer. Match the ID inside its `stateRoot/task-register-backups/*.lock`
with the private JSON journal. Compare the visible register, the original backup
and any `capturePath` beside the register to the recorded hashes. A competing edit
can be in the capture. Preserve it and reconcile the affected rows before removing
that capture and the exact lock. Verify the visible register and its Definition,
then use a pull-only refresh. A missing verification receipt does not establish
that the exchange failed. Never repeat a provider write to repair a local register.
