---
name: calendar-promotion
description: Check Calendar promotion completion and retry changes against retained receipt and refreshed mirror requirements.
---

A successful promotion must retain its receipt and include the exact verified provider effect in the refreshed Owned mirror. Otherwise users see completion while their local Calendar still lacks the approved event.

Run `node .agents/skills/calendar-promotion/run.mjs` through the host's verified external launcher. Set `JAVA` to a Java 21 wrapper that supplies external `java.io.tmpdir` and `-XX:-UsePerfData`. Dependencies must match this checkout's lockfile. The runner writes compact logs and `receipt.json` below external `TMPDIR`, deleting its disposable source/build tree after every outcome. Budget: one temporary source/build copy, under 300 MB including a disposable dependency copy. No live provider or Module is used.

Read each TLA+ result with pstack `/statechart`; supply `Promotion.tla`, its matching config, and `view.mjs`. Keep generated `chart.mmd` and its report with the receipt. `chart.mmd` here records the checked baseline; regenerate after model changes.

## Coverage and source binding

Sync base: `2811dff037dad09c9c856401d047b8c01b9dbe49`. `bindings.json` names Git blobs and SHA-256 values; each run records current bytes separately. Move this base and bindings forward only after reviewing the correspondence below against the new source.

- `src/calendar/promote-calendar-proposal.ts`: `promoteCalendarProposal` checks receipt identity, assesses the approved plan, executes remaining steps, rereads results, appends the receipt, refreshes and compares mirror contents, then marks promoted.
- `src/calendar/calendar-occupancy.ts`: assessment and `calendarContentMatches` establish the verified effect used by that final comparison.
- `src/calendar/file-calendar-promotion-journal.ts`: `appendOnce` retains the completion receipt. Its filesystem crash/locking semantics are outside this model.
- `src/commands/calendar-promote-command.ts`: command behavior. The process tests exercise dispatch by spawning `dist/src/cli.js` with the fake provider preload and checking stores, refresh and promotion.

`Write` abstracts completed assessment plus provider readback, not one atomic provider transaction. `Journal`, `Refresh`, and `Finish` follow the source order. Receipt and mirror booleans mean the exact assessed event identity/content, not arbitrary entries. `Retry` keeps accepted effects and receipt and reassesses; it does not issue a second distinct logical event. Freshness failures and read errors exit before completion and are omitted as safe terminal branches.

## Checks and interpretation

TLC uses the repository vendor JAR (SHA-256 `d15655eeaff4b3f7b3d65c46b838bc0f35d131b2ef4b1e473689b62c98d4726f`, TLC build `2026.10.24.013619`, revision `2ef2af8`). TLC exhausts one approved create effect and at most two invocations; refresh may include or omit that effect independently each time. `CompletionBindsReceiptAndMirror` requires effect, receipt and matching mirror whenever completion is reported. This is a bounded safety model, without fairness/liveness claims, arbitrary event contents, concurrency, provider guarantees, cancellation/tombstones, or filesystem crash durability.

The process oracle runs the existing successful create/retry test and missing-post-refresh test. The latter is strengthened in the disposable copy to assert one receipt for the proposal and one provider POST despite refusal. Both first attempt and retry must remain blocked and ready when the mirror omits the effect. This explicitly permits provider effects and a journal receipt before refusal; refusal does not imply rollback.

Two model mutations skip the mirror check or receipt append; both must violate the same completion invariant. Two corresponding TypeScript mutations in disposable copies must fail the same process assertions. The runner restores source, rebuilds, and requires the original assertions to pass. A mutant build error is a harness failure, not a killed mutation.

If current source fails, preserve its receipt/log and report the finding. If only the model fails, replay its path through the real process oracle before calling it a product defect. Use `/maintain-formal-verification-skill` when later changes invalidate the correspondence.
