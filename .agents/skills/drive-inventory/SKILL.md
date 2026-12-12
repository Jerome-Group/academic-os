---
name: drive-inventory
description: Verify metadata-only pagination, partial inventory and retry handling.
---

# Drive inventory

Use the [recovery workflow](../verify/features/folder-lifecycle.md). The client
is synthetic. Read [Drive safety](../../../docs/agents/safe-drive-testing.md)
before any integration run.

Run `bin/academic-os repo-models --subsystem drive-inventory --output "$fresh"`
at a clean revision. Compare [the chart](chart.mmd) with `pstack:statechart`
on `DriveInventory.tla`, `normal.cfg` and `view.mjs`. Trusting a partial result
must violate `NoPartialSuccess`.

One folder, one continuation and one transient retry bound the model.
`listDriveFolder` handles cursors and retries. `inventoryDriveModule` derives
completeness from diagnostics. In an isolated build, accept an empty cursor.
Require the malformed-page case to fail, then restore and rerun
`node --test dist/test/drive/inventory-drive-module.test.js`.
The [bindings](coverage.json) cover the adapter and fixtures. No live account,
atomic provider snapshot or sync convergence is implied.
