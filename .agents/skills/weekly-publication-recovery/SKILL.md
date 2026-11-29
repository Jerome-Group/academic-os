---
name: weekly-publication-recovery
description: Verify weekly maintenance publication and unknown-response recovery after changes to transport, immutable publication identity, retained intents or receipts.
---

# Weekly publication recovery

Keep the existing intent after a provider write whose response or exact readback is unconfirmed.
A missing or untrusted enumeration leaves the intent pending. A later match needs a fresh trusted
readback before it settles the original operation.

## Run

Build through [verify](../verify/SKILL.md) using owned external fixtures.

```sh
node --test dist/test/routine/weekly-publication-subprocess.test.js dist/test/routine/weekly-publication-admission.test.js
```

Require early refusal on conflicting identity, one send after an absent or untrusted readback and
an exact match to settle with no duplicate write. Run pstack `/statechart` on
[WeeklyPublicationRecovery.tla](WeeklyPublicationRecovery.tla) with `normal.cfg` and `view.mjs`,
then compare [chart.mmd](chart.mmd). `retry-unknown.cfg` must violate `OneSendPerIntent`.

In an owned compiled copy, remove the recovery refusal for unknown writes. Require the
late-commit and absent-create transport assertions to fail. Restore and rerun.

## Source and bounds

`dispatch` in `weekly-review.ts` persists the intent before sending. `recover` and `context`
observe the bound publisher and repository, find the recorded object and require an exact
readback before recording a receipt. `weekly-publication-journal.ts` persists private evidence.
The model covers one intent, mutable provider visibility and one possible duplicate send.
The compiled subprocess tests also cover causal conflicts, comments, anchors and state changes.
Provider availability, collection visibility and authentication in a live session need separate
observations. A successful enumeration is an as-of observation.

Refresh [coverage.json](coverage.json), the model and chart after covered changes.
