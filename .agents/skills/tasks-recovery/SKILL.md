---
name: tasks-recovery
description: Check durable Task journal identity when changing exact-plan replay, journal transitions, persistence, or recovery of confirmed task IDs.
---

# Task recovery identity

A persisted exact plan retains its digest and every known provider task ID across later writes and new-owner replay. Losing either can attach recovery to a different task or request.

Use installed dependencies and Node 24+, Java 21 with an external `java.io.tmpdir` and disabled PerfData. Set `TMPDIR`, `TMP`, `TEMP`, and `SQLITE_TMPDIR` to an owned external scratch directory. On this host invoke commands through the repository's required external launcher, then set those variables explicitly for its child.

Run from the repository root:

```sh
node .agents/skills/tasks-recovery/run.mjs
```

Require the positive and restored probes to report 30 schedules; both `task-id` and `plan-digest` source mutants must fail `exact journal identity mutation must be rejected`. Require positive TLC exit 0 and broken model exit 12 with `IdentityPreserved` violated. Inspect the printed evidence directory's `results.json`. A source hash refusal alone is not mutation evidence. The runner changes bundle inputs in memory; it never edits production source.

Read every TLA+ result with pstack `/statechart`, using `view.mjs`. The checked chart has nine states, eighteen arrows; it hides only steps staying within one displayed state. Recreate the chart through that skill's current runner, not a copied invocation here.

## Coverage and limits

`coverage.json` binds SHA-256 bytes and named Git blobs at the last checked revision. `task-operation-journal-file.ts`: `assertTransition` preserves digest and known identity, `parseJournal` validates record identity, queued `write` checks the previous disk record before atomic publication. `task-execution-plan.ts` parses and hashes exact plans. `task-execution.ts` maps uncertain/applied replay to existing task IDs; its provider behavior is contextual, not proved by this model. `journal-mutation-owner.ts` serializes callbacks; SQLite exclusion is a premise here, not a new concurrency proof.

`Prepare` models the initial prepared record; `Write` models one admitted, validated publication; `Replay` models read-only recovery. Model bounds: one operation, two exact-plan digests, unknown plus two provider IDs, five journal phases, arbitrary transition length. It checks 27 reachable states. Publication is atomic at the model level; OS durability, syscall failures, concurrent hostile writers, restore flows, CLI authorization, provider duplicate writes and network effects are excluded.

The compiled service probe uses the real file journal with a fresh private filesystem root per schedule and a new journal owner on every write/read. It checks all five persisted phases against three candidate IDs and two plans (30 schedules). It retains prior known identity after both refusal and successful same-record replay. No live Tasks, Modules, Calendar or Drive are contacted.

## Maintain

Before changing bindings, diff all bound source files from `syncRevision`; inspect moved callers and new journal writers. Update the model only to describe the actual protocol. Preserve any product counterexample as a finding. Rerun positive, both real source mutations, restored pass, and `/statechart`; advance source bindings only after agreement. Use `/maintain-formal-verification-skill` for subsequent upkeep. Evidence is bounded model safety plus compiled durable service evidence, not whole-system proof.
