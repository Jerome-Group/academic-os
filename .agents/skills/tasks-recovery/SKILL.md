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

Require the positive and restored probes to report 30 schedules; both `task-id` and `plan-digest` source mutants must fail `exact journal identity mutation must be rejected`. Require positive TLC exit 0 and broken model exit 12 with `IdentityPreserved` violated. Inspect the printed evidence directory's `results.json`. A source hash refusal alone is not mutation evidence. The runner changes bundle inputs in memory; it never edits production source.

Compare the [recovery flow](chart.mmd) with the executed model using Pstack statechart and `view.mjs`. The view groups steps within one displayed state.

## Direct operations

Build the CLI, then run `node .agents/skills/tasks-recovery/run-direct.mjs`. The configured
Module and Research MCP fixtures read the prior provider observation back at the send boundary.
An interrupted or unsafe capture must leave the provider untouched. The Module read also proves
the selected Task Register advances with verified recovery history and a freshness receipt.
The configured Research operation also updates its selected JSON Task Register and retains the
same provider preimage and freshness receipt. Run the Research store and CLI fixtures to verify
legacy selection before cutover, strict JSON refusal, retained annotations and stale-authority refusal:

```sh
node --test dist/test/tasks/research-task-register-store.test.js dist/test/cli/research-tasks-cli.test.js
```

Research register writes and migration use `withResearchProjectRecordOwner` with the canonical
project root. Rechecking the Definition digest under that owner prevents a writer that observed
legacy YAML from writing after JSON selection. The direct recovery model keeps its existing send
boundary and bounds; authority-cutover refusal is exercised by the compiled store fixtures.

Require the positive and restored fixtures to pass and the compiled mutation omitting the capture
to fail the zero-writes assertion. Read the retained `results.json`. Run pstack `statechart` on
[DirectRecovery.tla](DirectRecovery.tla) with `DirectRecovery.cfg`, `direct-view.mjs`, pinned TLC
and Java 21 in external scratch. Compare [the chart](direct-chart.mmd). Setting
`PermitMissingBackup = TRUE` must violate `SendRequiresBackup`.

The model bounds one configured direct invocation and one send. It abstracts complete observation,
durable capture, pre-send refusal and outcome reporting. The compiled checks exercise real file
recovery with injected provider state. Neither check establishes provider atomicity or locks an
unrelated Google editor. Direct calls use the recovery store without the exact-plan replay journal.

## Read-only refresh

Run `node --test dist/test/cli/tasks-refresh-cli.test.js dist/test/tasks/file-task-recovery-store.test.js dist/test/tasks/task-operation-journal-file.test.js`.
On a repeated pull the selected private snapshot must verify. Check the missing,
expired, damaged and changed-journal cases. A racing scan must refuse
publication. A stable scan must refresh the hint even for an old snapshot. The runtime checks own these observations. The delivery model
continues to cover the independent pre-send capture.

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
