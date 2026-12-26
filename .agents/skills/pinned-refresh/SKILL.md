---
name: pinned-refresh
description: Check exact selected-cohort and document refresh, including mounted preconditions, original-byte backups, and readback.
---

# Scoped pinned refresh

Refresh may replace the selected pinned copy after verifying its original bytes and retaining
the backup and displaced inode. A historical selection uses the same ownership rules as the active cohort.
Apply requires native exclusive rename and exchange support on the mount. The private recovery
root, supplied with `--recovery-root` or defaulted to the state root, must share the target filesystem.

## Run

Use the parent [verification skill](../verify/SKILL.md) to build and prepare private external
scratch. Run `node --test dist/test/cli/pinned-refresh-cli.test.js dist/test/mounted/replace-mounted-file.test.js`.
Inspect the historical fixture’s preview, backup, applied bytes, neighboring files and repeat
result. Read back the original inode after a write through its old open descriptor. Check late-edit and
lost-receipt holds, exclusive retention refusal, and final cleanup warnings through the mapped
fixtures. Use `PINNED_RECOVERY_TEST_STATE_BASE` with a disposable private directory on a
second verified filesystem to test the explicit recovery root and the cross-filesystem default refusal.
The same suite covers active and inactive Research projects for both record formats.

Copy `PinnedRefresh.tla`, its configs and `view.mjs` to external scratch. Run pstack
`/statechart` using `normal.cfg`, the repository’s pinned TLC, and Java with external temp
and PerfData disabled. Check the generated [chart](chart.mmd).
Run `ignore-scope.cfg`, `skip-backup.cfg`, and `lose-capture.cfg`. They must violate
`SelectedScopeOnly`, `BackupBeforeReplacement`, and `ChangedSourcePreserved` respectively.

In a scratch product copy, remove the requested document filter from the call to
`planPinnedDocumentRefresh` and rebuild. The compiled historical preview must show unwanted
paths and fail the exact scope assertion. Restore the filter and require the test to pass.

## Bindings and bounds

| Model step | Product behavior |
| --- | --- |
| `Preview` | The command selects a configured semester and one path from the pinned path registry. Observation reads that path and the planner retains this selection. |
| `VerifyAndBackup` | The executor proves each target and independently rereads verified backups before any rewrite. |
| `Stage` and `CheckSource` | The writer records intent, claims a sibling recovery marker, verifies staged bytes and checks the source again. |
| `Exchange`, `VerifyExchange` and `HoldConflict` | Native exchange retains the displaced inode. Both copies must match before the inode moves. Changed displacement or missing receipt retains a recovery hold. |
| `MoveOriginal` | Native exclusive rename moves the displaced inode into the private recovery directory. |
| `FinishCleanup` and `WarnCleanup` | Clearing the marker follows retention. A final sync error records verified publication and warns about cleanup. |
| `Interrupt` and `Refuse` | A second run reports any retained marker. An ordinary prepublication refusal leaves the destination intact. |

The model covers one existing selected copy, a neighboring scope, late edits through the original file descriptor, private retention and interruption.
Compiled fixtures also cover atomic creation of a missing copy, a lost native receipt and a
retry after reconciliation. Cloud synchronization and machine power loss need separate observation.
Verify live copies under the Drive safety procedure.

Check [coverage.json](coverage.json) against the named Git blobs. Refresh source bindings,
the compiled test and failure control, and the statechart after changes to the scoped operation.
