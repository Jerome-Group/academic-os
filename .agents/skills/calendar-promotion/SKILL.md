---
name: calendar-promotion
description: Check Calendar promotion completion and retry changes against retained receipt and refreshed mirror requirements.
---

A successful promotion must retain its receipt and include the exact verified effect in the
refreshed Owned mirror. For a singular cancellation, require the tombstone with the source event ID.

Run `node .agents/skills/calendar-promotion/run.mjs` through the host's verified external launcher. Set `JAVA` to a Java 21 wrapper that supplies external `java.io.tmpdir` and `-XX:-UsePerfData`. Dependencies must match this checkout's lockfile. The runner writes compact logs and `receipt.json` below external `TMPDIR`, deleting its disposable source/build tree after every outcome. Budget: one temporary source/build copy, under 300 MB including a disposable dependency copy. No live provider or Module is used.

Read each TLA+ result with pstack `/statechart`; supply `Promotion.tla`, its matching config, and `view.mjs`. Keep generated `chart.mmd` and its report with the receipt. `chart.mmd` here records the checked baseline; regenerate after model changes.

## Coverage and source binding

Checked product revision `6171c328a644d008fca653efcd7f62969a1c9c1a`.
`bindings.json` binds exact Git blobs and SHA-256 values, including the current fixture bytes.

- `src/calendar/promote-calendar-proposal.ts`: `promoteCalendarProposal` checks receipt identity, assesses the approved plan, executes remaining steps, rereads results, appends the receipt, refreshes and compares mirror contents, then marks promoted.
- `src/calendar/calendar-occupancy.ts`: assessment and `calendarContentMatches` establish the verified effect used by that final comparison.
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
filesystem crash durability are outside the model.

The process oracle runs successful create and cancellation with retry and their missing-Refresh
cases. The missing-evidence cases require both attempts to stay blocked and ready, one retained
receipt, and one provider POST or DELETE. Calendar can accept the effect before Promotion refuses
completion. The cancellation fixture verifies the exact DELETE, provider absence and a fresh
mirror holding only an unrelated tombstone.

[MissingMirror.cfg](MissingMirror.cfg) and [MissingJournal.cfg](MissingJournal.cfg) must violate
`CompletionBindsReceiptAndMirror`. [MissingTombstone.cfg](MissingTombstone.cfg) must violate
`CancellationBindsTombstone`. The corresponding TypeScript control accepts any tombstone.
All three TypeScript mutations must compile and fail their named process oracle. The runner
restores source, rebuilds and reruns the original cases.

If current source fails, preserve its receipt/log and report the finding. If only the model fails, replay its path through the real process oracle before calling it a product defect. Use `/maintain-formal-verification-skill` when later changes invalidate the correspondence.
