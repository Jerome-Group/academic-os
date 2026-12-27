---
name: tasks-recovery
description: Verify configured direct Task recovery before sending and exact-plan journal identity across replay and recovery of confirmed task IDs.
---

# Task recovery identity

A persisted exact plan retains its digest and every known provider task ID across later writes and new-owner replay. Losing either can attach recovery to a different task or request.

Use installed dependencies and Node 24+, Java 21 with an external `java.io.tmpdir` and disabled PerfData. Set `TMPDIR`, `TMP`, `TEMP`, and `SQLITE_TMPDIR` to an owned external scratch directory. On this host invoke commands through the repository's required external launcher, then set those variables explicitly for its child.

Run from the repository root:

```sh
node .agents/skills/tasks-recovery/run.mjs
```

Require the positive and restored probes to report 30 schedules; both `task-id` and `plan-digest` source mutants must fail `exact journal identity mutation must be rejected`. Run `bin/academic-os repo-models --subsystem tasks-recovery --output "$aos_models"` with a fresh external output path. Require positive TLC exit 0 and broken model exit 12 with `IdentityPreserved` violated. Inspect the printed evidence directory's `results.json`. A source hash refusal alone is not mutation evidence. The runner changes bundle inputs in memory; it never edits production source.

Compare the [recovery flow](chart.mmd) with the executed model using Pstack statechart and `view.mjs`. The view groups steps within one displayed state.

Run `node --test dist/test/cli/tasks-apply-plan-cli.test.js` for exact-plan completion recovery.
New and prepared external Module completion plans refuse before provider access.
The first-party evidenced route accepts one exact provider Task ID. Verify an already
completed Task with GET, full LIST and register readback while preserving the issuer
timestamp and sending zero PATCH requests. Historic uncertain sends keep their
original plan and verify by the exact provider ID. Applied replays send zero provider
mutations.

Run `node --test dist/test/tasks/task-execution.test.js dist/test/tasks/task-lifecycle-execution.test.js`
for action-level controls. Contradictory GET or full LIST, stale backup, terminal or
unsupported targets, and a changed local register must block an applied result.
Date-only due dates and notes must agree with the provider and verified mirror. An
unknown creation retains its occurrence reservation and cannot send again.
The first write under each new journal owner syncs the reservation. Later
checkpoints revalidate the private file and reuse that publication only while
its bytes and revision still match. Operation phase writes sync independently.
The file-journal test exercises new ownership, same-byte replacement,
same-inode change, deletion, and invalid reservation refusal.
Configured tests confirm explicit adoption of an exact ID through Finish
resume, `tasks_apply_plan`, and the original direct Module or Research create.
For direct calls, repeat the original fields and occurrence with
`reconcile_create_json`. Require the original timing digest when supplied by
the retained plan. Reject a different intent, Task ID or evidence reference.
The ID must be absent from the preserved preimage and agree with the original
operation, provider and lifecycle. Before reconciliation, require a tool error
and a byte-identical register after the uncertain send and refused retries.
Reconcile split continuations only while the parent Finish slot remains
authoritative. Inspect the request log for one
POST across the lost reply and all retries, with native timing still pending.
A timed exact-plan change to a continuation must refuse before any PATCH,
including when its timing contains the requested day and its operation
contains only title or notes.
An exact supersession after a pre-send refusal retires the original plan
against replay.

## Direct operations

Build the CLI, then run `node .agents/skills/tasks-recovery/run-direct.mjs`. The configured
Module and Research MCP fixtures read the prior provider observation back at the send boundary.
An interrupted or unsafe capture must leave the provider untouched. The Module read also proves
the selected Task Register advances with verified recovery history and a freshness receipt.
The configured Research operation also updates its selected JSON Task Register and retains the
same provider preimage and freshness receipt. Run the Research store and CLI fixtures to verify
strict JSON refusal, retained annotations and stale-authority refusal.

```sh
node --test dist/test/tasks/research-task-register-store.test.js dist/test/cli/research-tasks-cli.test.js
```

Research register writes use `withResearchProjectRecordOwner` on the canonical
project root and recheck the Definition digest before publication.

Require the positive and restored fixtures to pass. The missing-capture source mutant must fail the
zero-writes assertion. The deferred-capture source mutant must fail the assertion at the exact
provider PATCH boundary. Read the retained `results.json`. Run pstack `statechart` on
[DirectRecovery.tla](DirectRecovery.tla) with `DirectRecovery.cfg`, `direct-view.mjs`, pinned TLC
and Java 21 in external scratch. Compare [the chart](direct-chart.mmd). Setting
`PermitMissingBackup = TRUE` must violate `SendRequiresBackup`.

The model bounds one configured direct invocation and one send. It abstracts complete observation,
durable capture, pre-send refusal and outcome reporting. The compiled checks exercise real file
recovery with injected provider state. Neither check establishes provider atomicity or locks an
unrelated Google editor. Direct calls prepare or resume an exact-plan journal and use the durable preimage before any first send. A known Task ID remains bound when readback conflicts. A good retry verifies that ID without another write.
A scoped Finish inspect and resume recover interrupted native timing with the
same Task journal. Its explicit reconciliation path refuses a fresh provider
send, including when the Task journal has no operation to reconcile.

## Read-only refresh

Run `node --test dist/test/cli/tasks-refresh-cli.test.js dist/test/tasks/file-task-recovery-store.test.js dist/test/tasks/task-operation-journal-file.test.js`.
An older observation must leave the current receipt and its last success intact.
Run `node --test dist/test/tasks/read-task-register.test.js` to replay an older
refresh paused after capture. A newer no-change pull succeeds and its receipt
matches the unchanged register once both calls finish. Holding the real receipt
owner in another process blocks a register overwrite while an independent target
refreshes in the same state root.
The restore probe advances the clock during local publication and checks the
receipt against the original provider observation time.

Run `node --test dist/test/tasks/google-tasks-client.test.js dist/test/tasks/pagination-recovery.test.js dist/test/tasks/file-task-refresh-receipt-store.test.js dist/test/tasks/task-restore.test.js`.
Complete paging requires unique IDs and bounded pages and items. A refused
walk leaves the mirror untouched. A complete retry records the new provider
state. Run the exact register reads and unavailable provider cases in
`dist/test/operations/configured-direct-task-recovery.test.js`. The fixture
selects an ID on the second page, checks the full recovery snapshot and count,
and distinguishes fresh absence from a stale empty result.

For list provisioning, run `node --test dist/test/cli/tasks-provision-cli.test.js dist/test/tasks/provision-task-list.test.js`.
Competing applies must emit at most one POST before register binding. A known
create ID must be visible to the reader. Replay recovers that ID after retitle
or interrupted register publication. An unknown-ID send must block another POST
and title-only adoption. Recover by supplying the owner-verified ID and evidence
reference. The fixture refuses incumbent IDs from the pre-send observation,
refuses invisible IDs, and binds the exact newly created ID without another POST. Interrupt cleanup after
removing a legacy ID sidecar. Reject an unrelated visible register binding, then
replay the original binding with zero additional POSTs.

A repeated pull must read back the register and verify the selected snapshot.
Remove that snapshot and check that a complete capture replaces it. Corrupt it
and check for a stale receipt. A changing journal or unreadable history must
block a new capture. Warm listings and captures must recheck private file metadata and exact bytes.
Same-size changes, wrong filenames and orphaned pins must fail closed.
The runtime fixtures also verify a second full read before reuse or pruning.
Assignment fixtures check safe source links, filtered access data, matching live
and recovered observation digests, and a restore refusal with zero creates.
The model
covers the independent pre-send capture.

## Coverage and limits

`coverage.json` binds SHA-256 bytes and named Git blobs at the last checked revision. `task-operation-journal-file.ts`: `assertTransition` preserves digest and known identity, `parseJournal` validates record identity, queued `write` checks the previous disk record before atomic publication. `task-execution-plan.ts` parses and hashes exact plans. `task-execution.ts` maps uncertain/applied replay to existing task IDs; its provider behavior is contextual, not proved by this model. `journal-mutation-owner.ts` serializes callbacks; SQLite exclusion is a premise here, not a new concurrency proof.

`Prepare` models the initial prepared record; `Write` models one admitted, validated publication; `Replay` models read-only recovery. Model bounds: one operation, two exact-plan digests, unknown plus two provider IDs, five journal phases, arbitrary transition length. It checks 27 reachable states. Publication is atomic at the model level; OS durability, syscall failures, concurrent hostile writers, restore flows, CLI authorization, provider duplicate writes and network effects are excluded.

The compiled service probe uses the real file journal with a fresh private filesystem root per schedule and a new journal owner on every write/read. It checks all five persisted phases against three candidate IDs and two plans (30 schedules). It retains prior known identity after both refusal and successful same-record replay. No live Tasks, Modules, Calendar or Drive are contacted.

## Maintain

Before changing bindings, compare the exact-plan sources with `syncRevision` and direct sources
with `directSyncRevision`. Inspect moved callers and new writers. Replay the affected compiled
fixtures, source mutations and restored passes. Regenerate the affected chart. Advance source
bindings only after the code and model agree. Use pstack `maintain-formal-verification-skill` for
subsequent upkeep.
