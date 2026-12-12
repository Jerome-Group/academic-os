---
name: pinned-refresh
description: Check exact selected-cohort and document refresh, including mounted preconditions, original-byte backups, and readback.
---

# Scoped pinned refresh

Refresh may replace the selected pinned copy after verifying its original bytes and retaining
the backup. A historical selection uses the same ownership rules as the active cohort.

## Run

Use the parent [verification skill](../verify/SKILL.md) to build and prepare private external
scratch. Run `node --test dist/test/cli/pinned-refresh-cli.test.js`. Inspect the historical
fixture’s preview, backup, applied bytes, neighboring files and repeat result.
The same suite covers active and inactive Research projects for both record formats.

Copy `PinnedRefresh.tla`, its configs and `view.mjs` to external scratch. Run pstack
`/statechart` using `normal.cfg`, the repository’s pinned TLC, and Java with external temp
and PerfData disabled. Check the generated [chart](chart.mmd).
Run `ignore-scope.cfg` and `skip-backup.cfg`. They must violate
`SelectedScopeOnly` and `BackupBeforeReplacement`, respectively.

In a scratch product copy, remove the requested document filter from the call to
`planPinnedDocumentRefresh` and rebuild. The compiled historical preview must show unwanted
paths and fail the exact scope assertion. Restore the filter and require the test to pass.

## Bindings and bounds

| Model step | Product behavior |
| --- | --- |
| `Preview` | The command selects a configured semester and one path from the pinned path registry. Observation reads that path and the planner retains this selection. |
| `VerifyAndBackup` | The executor proves each target and independently rereads verified backups before any rewrite. |
| `Write` or `Refuse` | The writer reproves ordinary materialized ancestry and exact source bytes, then replaces and reads back the selected copy or refuses. |

The model checks one existing selected copy, one neighboring scope, and an edit before
replacement. Its backup and replace steps abstract filesystem durability. Compiled fixtures
cover real local file effects, not cloud sync, parallel writers or machine failure.
Verify live copies separately under the Drive safety procedure.

Check [coverage.json](coverage.json) against the named Git blobs. Refresh source bindings,
the compiled test and failure control, and the statechart after changes to the scoped operation.
