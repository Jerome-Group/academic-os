---
name: manual-delivery
description: Verify scoped dashboard requests, one manual pull per selected site and readback of academic copies.
---

# Manual delivery

Use the [maintenance journey](../verify/features/maintenance.md#local-dashboard).
The [source bindings](coverage.json) cover the approval, dashboard server,
selection, producer response, filing and the actual CLI fixture.

```sh
node --test dist/test/dashboard/manual.test.js
bin/academic-os repo-models --subsystem manual-delivery --output "$aos_proof/manual"
```

Compare the [chart](chart.mmd) with [Delivery](Delivery.tla). Select two
roles, the one project or all three sites. A fourth site is excluded.
An empty selection models HTTPS-only sign-in and filing edits. It can request
the fixed local login window or queue a filename, folder or guidance without dispatching a pull.
Replay the owner override through filing, preserve the prior copy, reject changed
extensions and replayed submissions, and keep untouched holds eligible for daily review.
The model compares the issuing and submitting origins. Test direct and
HTTPS requests, mismatches and an invalid origin. Expiry, opt-in and
current approval form one permission. Receipt freshness, identity and registered
bytes form one proof. The test checks those inputs separately. It runs
the compiled filing command in a temporary home and uses a fixture for
campus access. Keep installed browser and producer proof separate.

Require a passing normal case. Require exit 12 for admission without
permission (`ExplicitRequest`), crossing origins (`OriginBound`),
an extra site (`SelectedOnly`), repeated
dispatch (`OncePerSite`), a claim without readback (`CurrentProof`),
continuing a held batch (`StopBatch`) and dropping a selection (`AllSelected`).
Check that the selected tutorial and Research copies exist. Reopen after
a stale receipt. A changed local copy must survive without a verified badge.
Repeat with a personal edit to the lesson and then to its linked transcript.
Require a clean read-only gallery preview before displaying a verified result.
