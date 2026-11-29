---
name: import-receipts
description: Verify NTULearn receipt freshness after changes to importer root selection, receipt schemas, lifecycle, timestamps or status reporting.
---

# NTULearn import receipt freshness

A configured root reports current only after reading a complete valid producer receipt within
the configured freshness bound. Missing, invalid, running, partial, failed and stale remain
distinct observations. The producer still owns the upstream synchronization.

## Run

Build with [verify](../verify/SKILL.md) in owned external scratch. Run the compiled import workflow.

```sh
node dist/src/cli.js capabilities verify --workflow imports --json
```

Read the actual configured CLI fixture output. Require ahead-of-clock, unreadable, missing and
partially completed evidence to stay visible. Check freshness at its inclusive deadline and
that changing the configured deadline can turn a completed receipt from current to stale.
Verify invalid roots and healthy siblings retain their separate results.

Run pstack `/statechart` on [ImportReceiptFreshness.tla](ImportReceiptFreshness.tla) with
`normal.cfg` and `view.mjs`. Compare [chart.mmd](chart.mmd). `ignore-freshness.cfg` must violate
`CurrentRequiresValidRecentCompletion`. In a compiled scratch copy, make the completed receipt
branch always return current. The actual CLI stale case must fail. Restore and rerun.

## Source and bounds

`observeModuleImportStatus` derives roots from the admitted Definition and reads the ordinary
receipt under each exact root. `validateImportStatusReceipt` checks producer, lifecycle, counts
and UTC chronology. `evaluateImportStatusReceipt` applies the age limit after completion.
`runImportStatus` retains sibling status and selection errors in the cohort report.

The model covers one declared root. Time is reduced to recent and old completed receipts;
compiled cases exercise actual timestamps and safe filesystem observations. A read-only
configured `imports status` proves current receipt observations for the sampled sources.
Upstream completeness and producer-side sync execution need separate evidence.

Update [coverage.json](coverage.json), the model and chart together after scoped changes.
