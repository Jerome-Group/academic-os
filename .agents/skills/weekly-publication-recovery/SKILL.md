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

Require early refusal on identity conflicts. Absent or untrusted enumeration keeps the intent pending.
Require a matched enumeration followed by an unavailable or edited direct comment GET
to leave the intent pending with no second POST. A later exact GET must settle it once.
Run pstack statechart on [WeeklyPublicationRecovery.tla](WeeklyPublicationRecovery.tla) with
`normal.cfg` and `view.mjs`, then compare [chart.mmd](chart.mmd).
`retry-unknown.cfg` must violate `OneSendPerIntent`. `skip-direct-readback.cfg` must violate
`ReceiptRequiresExactReadback` by settling from enumeration alone.

In an owned compiled copy, replace the pending-comment recovery call to `port.readComment`
with the enumerated record. Both unavailable and edited transport cases must fail.
Restore the direct GET and rerun. The resend control removes the recovery refusal for
unknown writes and must fail the late-commit and absent-create transport assertions.

## Source and bounds

`dispatch` in `weekly-review.ts` persists the intent before sending. `recover` and `context`
observe the bound publisher and repository, find the recorded object and require an exact
readback before recording a receipt. `weekly-publication-journal.ts` persists private evidence.
The model covers one intent, mutable provider visibility, an independent direct GET
and one possible duplicate send. It abstracts identity and byte comparison into the GET outcome.
The covered product sources were checked at `6171c328a644d008fca653efcd7f62969a1c9c1a`.
The compiled subprocess tests also cover causal conflicts, comments, anchors and state changes.
Provider availability, collection visibility and authentication in a live session need separate
observations. A successful enumeration is an as-of observation.

Refresh [coverage.json](coverage.json), the model and chart after covered changes.
