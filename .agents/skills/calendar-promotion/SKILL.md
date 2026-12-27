---
name: calendar-promotion
description: Check Calendar promotion completion and retry changes against retained receipt and refreshed mirror requirements.
---

A successful promotion must retain its receipt and include the exact verified effect in the
refreshed Owned mirror. For a singular cancellation, require the exact retained source tombstone.
An interrupted, unjournalled singular cancellation also requires a durable admitted plan and exact
provider prefix before it can finish without another DELETE.

Through the host's verified external launcher, run both commands from the repository root:

```sh
bin/academic-os repo-models --subsystem calendar-promotion --output "$aos_models"
node .agents/skills/calendar-promotion/run.mjs
```

Use a fresh external output path, Java 21, and dependencies matching this checkout's lockfile.
The shared model runner stages the pinned TLC JAR and supplies external JVM temp paths and
disabled PerfData. The CLI runner builds one disposable tree with private incremental state and
links the checkout's installed dependencies. It uses a simulated provider and isolated state,
writes compact logs and `receipt.json` below external `TMPDIR` and removes the disposable tree.
A cleanup failure keeps the receipt and fails the run.

Read each TLA+ result with pstack `/statechart`; supply `Promotion.tla`, its matching config, and `view.mjs`. Keep generated `chart.mmd` and its report with the receipt. `chart.mmd` here records the checked baseline; regenerate after model changes.

## Coverage and source binding

The runner checks exact Git blobs and SHA-256 values in `bindings.json`, including the fixture bytes.

- `src/calendar/promote-calendar-proposal.ts`: `promoteCalendarProposal` checks receipt identity, assesses the approved plan, executes remaining steps, rereads results, appends the receipt, refreshes and compares mirror contents, then marks promoted.
- `src/calendar/calendar-occupancy.ts` and `src/calendar/calendar-mutation-state.ts`: assessment matches the accepted plan prefix and checks final provider and mirror results against its approved state.
- `src/calendar/file-calendar-proposal-store.ts` and `src/calendar/save-assessed-calendar-proposal.ts`: file-backed Calendar commands share workspace ownership and retain the exact admitted plan before provider writes. A replacement preview requires a definitive first-write rejection and fresh exact zero-step readback. The earlier admission is retained under its retired ID. Every ready review gets a fresh
  approval ID while keeping its provider idempotency key. Receipt-backed plans remain available
  for exact retry after other previews.
- `src/calendar/file-calendar-promotion-journal.ts`: `appendOnce` retains the completion receipt. Its filesystem crash/locking semantics are outside this model.
- `src/commands/calendar-promote-command.ts`: command behavior. The process tests exercise dispatch by spawning `dist/src/cli.js` with the fake provider preload and checking stores, refresh and promotion.

`Write` abstracts completed assessment plus provider readback. `Journal`, `Refresh`, and
`Finish` follow the source order. The mirror boolean represents exact create identity and content.
The tombstone boolean represents the exact cancelled event ID. `Retry` keeps accepted effects and
receipt and reassesses. Freshness failures and read errors are outside the modeled completion gate.

## Checks and interpretation

TLC uses the [pinned repository JAR](../seed-ownership/vendor/README.md). It exhausts one approved
create or singular cancellation and at most two invocations. Each Refresh can include or omit the
exact evidence. The model assumes a fresh target mirror exists at the final gate.
`CompletionBindsReceiptAndMirror` requires verified effect and receipt for both operations and
verified mirror content for create. `CancellationBindsTombstone` requires a matching tombstone.
Recurrence trimming, other operations, concurrent writers, provider semantics, liveness and
filesystem crash durability are outside the model. The existing completion invariant covers the
final gate. Pre-send admission and interrupted recovery are exercised by the process oracle.
Evicted approval IDs, repeated rejected-admission replacement, legacy series receipt reconciliation and late surviving members
are covered by CLI fixtures outside this model.

The process oracle runs successful create and cancellation with retry and their missing-Refresh
cases. The missing-evidence cases require both attempts to stay blocked and ready, one retained
receipt, and one provider POST or DELETE. Calendar can accept the effect before Promotion refuses
completion. The cancellation fixture verifies the exact DELETE, provider absence and a fresh
mirror holding only an unrelated tombstone. The process cases also hold the ID
constant while changing tombstone content or recording invited access.

[MissingMirror.cfg](MissingMirror.cfg) and [MissingJournal.cfg](MissingJournal.cfg) must violate
`CompletionBindsReceiptAndMirror`. [MissingTombstone.cfg](MissingTombstone.cfg) must violate
`CancellationBindsTombstone`. The TypeScript controls accept any tombstone, ignore content,
or ignore invited access. The admission control
simulates a provider DELETE accepted just before process exit and fails when pre-send admission is bypassed.
The TypeScript mutations must compile and fail with the expected assertion diagnostic in their named process oracle. The runner
restores source, rebuilds and reruns the original cases.

If current source fails, preserve its receipt/log and report the finding. If only the model fails, replay its path through the real process oracle before calling it a product defect. Use `/maintain-formal-verification-skill` when later changes invalidate the correspondence.
