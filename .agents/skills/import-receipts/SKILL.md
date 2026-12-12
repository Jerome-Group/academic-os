---
name: import-receipts
description: Verify the binding, schedule, site evidence and material used by Academic OS.
---

# Scheduled imports

Follow [verify](../verify/SKILL.md) and run these commands in owned scratch.

```sh
bin/academic-os capabilities verify --workflow imports --json
node --test dist/test/cli/offering-readiness-cli.test.js
bin/academic-os repo-models --subsystem import-receipts --output "$new_output"
```

Require separate outcomes for two sites with the same filename, a bound
project without an active Module, a missed start, refusal, unread announcements,
a changed schedule and a same-length edit. A race must release no affected
editions. Compare a warm run with the first check. For release integration
use the [paired exercise](../../../docs/import-status-contract.md#paired-exercise).

Compare [the chart](chart.mmd) with `ImportReceiptFreshness.tla` using Pstack
statechart, `normal.cfg` and `view.mjs`. The model reduces one enabled site to
verified, invalid, legacy or absent evidence. Its window groups a timely run
and a successful catch-up. An old start represents missed coverage.
`ignore-freshness.cfg` must violate `CurrentRequiresVerifiedScheduledCompletion`.

In an isolated compiled copy, change the complete-site branch of `inspectSite`
to report current outside its window. The scheduled-start test and the CLI
readiness test must reject the false current result. Restore and rerun.

The model abstracts file reads, hashing and time. Runtime tests exercise
the declared paths, actual bytes and clock boundaries. Check the private
course configuration separately for local acceptance. Only the owner can
verify live upstream acquisition.
