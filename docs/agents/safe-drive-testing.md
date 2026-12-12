# Safe Drive testing

Choose the tier before reading or writing:

- **Contract tests** use synthetic trees outside all Drive mounts.
- **Live acceptance audits** read the exact configured target. Keep credentials read-only.
- **Drive integration tests** require explicit opt-in and an isolated test-root Drive ID.
- **Mounted writes** change authorized real content through Drive for Desktop. Follow the
  target-specific procedure and the checks below.

Real Module and Research folders are separate from integration fixtures. Keep configs, recovery
evidence and journals private.

## Fail closed before a Drive integration run

Require the explicit integration flag, the exact test-root ID and matching canary, and credentials
limited to the required operations. Confirm the root is outside every semester, Module, Research
and recovery root. Require a complete paginated inventory and reconcile all artifacts from earlier
runs before writing.

Create one run folder. Mark it and every descendant with the same random run ID. Journal intent
and result for each call. A batch can partially succeed.

## Clean exact owned artifacts

Permanent deletion applies only to proved synthetic artifacts. Re-list the run folder and the
run markers through all pages. Require the journal, descendants and marked objects to agree exactly.
Refuse cleanup for an unmarked descendant, a marked item outside the run or missing provenance.
Delete only the recorded IDs, deepest first and the run folder last. Leave Drive Trash alone.
Then re-list both lookups and require zero remaining artifacts. Keep the journal and stop new
runs if the cleanup or readback fails.

## Protect real academic targets

For API work, bind the exact Drive IDs. Use complete paginated inventory and require fresh identity
checks. Missing checksums or revisions mean the evidence is unavailable.

Seed adds to the exact configured target and preserves existing contents. Review a complete preview
before applying and retain its journal. Research intake must use ordinary materialized source files
with matching declared SHA-256. Retain the approved manifest and exact sources for resume.

Pinned refresh replaces only selected shared files. Back up and verify each exact original before
replacement. Resolve invalid UTF-8, unsafe paths, changed source bytes or incomplete target
selection before proceeding. After a partial run, read the completed operations and original-byte
backups before deciding how to continue.

Preserve importer originals, Owner-authored work and provenance. Keep append-only registers
append-only. Before an authorized correction that could lose original bytes, verify a recovery
copy outside the live Drive root and keep it until independent readback. Drive Trash alone cannot
establish recovery.

## Prove a mounted write before it happens

1. Resolve the real path inside the configured root. Require ordinary contained ancestors and
   materialized source and target files.
2. Take a new name exclusively. Replace only a file the operation owns, using a complete staged
   file and one rename. A mount overwrite does not go through Drive Trash.
3. Immediately recheck the exact identity and preconditions, including byte digests where the
   operation depends on contents. Stop if they changed.
4. Journal the paths and outcome. Reread the intended result and reconcile unknown or partial effects
   before retrying.

Keep the proof for the exact affected target. Do not reuse a synthetic or stale readback as live
acceptance.
