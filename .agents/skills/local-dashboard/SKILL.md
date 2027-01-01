---
name: local-dashboard
description: Verify local dashboard freshness, private fields, service failures and isolated recovery.
---

# Local dashboard

Follow [maintenance](../verify/features/maintenance.md#local-dashboard).
Use the compiled CLI and an isolated configuration. Check the [bindings](coverage.json)
and compare the [chart](chart.mmd) to the local read, mismatch, attention and refresh cases.

```sh
node --test dist/test/dashboard/*.test.js
bin/academic-os repo-models --subsystem local-dashboard --output "$aos_proof/dashboard-model"
```

[Dashboard](Dashboard.tla) pairs five possible observations in each of two
channels with a launcher error flag and three filing relationships. The normal configuration must pass.
Require exit 12 from each control. Stale acceptance violates `DailyEvidence`,
channel substitution violates `IndependentVideo`, a hidden timeout violates
`LauncherFailureVisible`, private output violates `PublicFieldsOnly`, a
mutation violates `ReadOnly` and accepting a different completed attempt
violates `ExactFiling`. Counting a live week and its identical archive
twice violates `OneWeekOnce`. Compare the three retention states to the
interrupted rollover test. The Usage filter test exercises real GET routes for Singapore day boundaries,
model isolation, measured tokens, partial estimates and redaction. Check
the chart and table at phone and desktop widths. Compare success and cost coverage with the receipts and confirm expected chat exclusions leave import health current. The model abstracts time windows and file
validation into observations. Check those and the HTTP listener in the
compiled tests. Replay forwarded requests against a changing interface
list. Direct access requires the current tailnet IPv4 or loopback on
the bound port. For HTTPS, match the owner-only origin, Host and Serve
headers. Change the port and remove the pin. Both must refuse access
while loopback still works. Check open and cancelled Task rows against saved registers and verify that refresh preserves edits. Check that planned task dates never appear as assessment dates. The model begins after HTTP admission.
It covers status reads. For explicit posts and academic copies use the
[manual delivery suite](../manual-delivery/SKILL.md).

In an isolated copy of the build, remove just the attempt ID comparison
in the campus reader. The crossed-attempt test must reject a displayed
success. Restore the compiled file and rerun it.
