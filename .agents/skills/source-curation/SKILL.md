---
name: source-curation
description: Check edition decisions, exclusive copy placement and retry after interruption.
---

# Source curation

Use [verify](../verify/SKILL.md) for the build and private scratch. Run

```sh
bin/academic-os capabilities verify --workflow imports --json
bin/academic-os repo-models --subsystem source-curation --output "$new_output"
```

An interrupted placement must never overwrite an edited file or append a
second decision for the same edition. The CLI test stops after placing a copy,
deletes the derived database and retries. Check the inode, digest, register,
conflicting edit and the separate Research case. The paired exercise in
[the import guide](../../../docs/import-status-contract.md#paired-exercise)
uses two sites and keeps both issues of one attachment.

Use Pstack `/statechart` on `EditionPlacement.tla` with `normal.cfg` and
`view.mjs`. Compare the executed model with [the chart](chart.mmd). `Check`
reads decisions in `curate` and `Place` follows `ensureCopy`. `Stage` prepares
the complete updated register. `Readback` checks the import and copy again.
`Exchange` swaps the files. `Compare` verifies the captured bytes before
removing them. A mismatch must retain both. `Restart` drops process state. `ignore-register.cfg` must break `OneDecisionPerEdition`.
A retry then treats a recorded edition as new and appends twice.

The model bounds one writer, one choice, one destination and two possible
decisions. It abstracts native rename, short writes and competing edits as
outcomes. It excludes power loss, open handles writing after inspection,
replication and academic judgment. The CLI tests disrupt staging and both
sides of the exchange, edit the register at the swap and check recovery. Treat a failing case as a product issue if the
actual call order permits it. Resolve a model mismatch against that order.

In an isolated compiled copy, skip the lookup of the prior decision in
`curation/apply.js`. The interrupted-placement CLI test must fail on retry.
Restore the compiled bytes and require the case to pass again. Review the
[bound sources](coverage.json) before refreshing them. Use the most recent
commit to that file for the last synchronized revision and run
`/maintain-formal-verification-skill` when behavior changes.
