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
The model collapses host, origin, expiry, opt-in and unchanged approval
into permission. It represents receipt freshness, identity and registered
bytes as one proof. The test checks those inputs separately. It runs
the compiled filing command in a temporary home and uses a fixture for
campus access. Keep installed browser and producer proof separate.

Require a passing normal case. Require exit 12 for admission without
permission (`ExplicitRequest`), an extra site (`SelectedOnly`), repeated
dispatch (`OncePerSite`), a claim without readback (`CurrentProof`),
continuing a held batch (`StopBatch`) and dropping a selection (`AllSelected`).
Check that the selected tutorial and Research copies exist. Reopen after
a stale receipt. A changed local copy must survive without a verified badge.
Repeat with a personal edit to the lesson and then to its linked transcript.
Require a clean read-only gallery preview before displaying a verified result.
