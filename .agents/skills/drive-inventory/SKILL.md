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
The folder-page model covers pagination for one listing. The runtime suite covers
folder and shortcut graphs and reuse across paths within one inventory.
After building, run `node --test dist/test/drive/*.test.js` for runtime
coverage. Require partial inventory for repeated ancestors and preserve
entries through both valid paths, including trash evidence. Require a complete
listing to serve all remaining paths, a partial listing to stay retryable, and
a new inventory to read fresh pages. Require one
diagnostic per shortcut loop regardless of listing order and separate
diagnostics for shortcut-to-ancestor paths. Conflicting targets for a single
shortcut must mark the inventory partial in either listing order.
For adapter parity, omit
`30 Assessments/10 Quizzes` from the mounted inventory in a disposable
build. The declared-tree assertion must fail. Restore and rerun.

The [bindings](coverage.json) cover the adapter and fixtures. No live account,
atomic provider snapshot or sync convergence is implied.
