---
name: module-yaml-retirement
description: Verify legacy Module YAML retirement after changes to selected lineage, independent backups, exact plans or recoverable mounted moves.
---

# Recoverable Module YAML retirement

Retirement removes only the four legacy Admin paths after selected JSON validation. Each YAML
must project byte-for-byte to its corresponding immutable current or historical record. Provider
Task updates may select a newer record; the original immutable conversion remains its lineage.

## Run

Build with [verify](../verify/SKILL.md) in owned external scratch. Set
`AOS_YAML_BACKUP_TEST_ROOT` to an owned fixture directory on a different filesystem from `TMPDIR`.
Run `node --test dist/test/migration/retire-module-yaml-cli.test.js`.
Require exact raw originals in both independent backup and mounted recovery, unchanged selector,
all four live YAML paths absent and interrupted same-plan completion. Stage after retirement
and apply the empty plan. Require `current` and unchanged capture and backup listings. An arrival
after staging must refuse before either listing changes. Changed YAML, unknown
lineage, corrupt backup, an arriving recovery target and a same-filesystem backup must refuse without removing originals.

In an isolated compiled copy, bypass only `backup.dev === module.dev` in `retireModuleYaml`.
The same-filesystem backup assertion must fail. Restore exact bytes and rerun.
Remove the empty-plan return in a separate compiled mutation. The fresh replay must fail its
mounted capture listing comparison. Restore the return and require the CLI case to pass.

Use pstack statechart on [RetireYaml.tla](RetireYaml.tla) with `normal.cfg` and `view.mjs`.
Compare [chart.mmd](chart.mmd). `ignore-backup.cfg` must violate
`RetirementRequiresIndependentBackup`. `ignore-empty-plan.cfg` must violate
`NoArtifactsForEmptyPlan`.

## Source and bounds

`retireModuleYaml` stages exact inode/metadata, raw hashes, JSON lineage and selector under the
shared Module record owner. Apply reopens durable backup bytes before moving any live source.
A native no-replace rename uses pinned source and destination directory handles.
A verified empty plan returns before opening backup or capture directories. The per-plan
mounted capture retains originals and an intent. Retry checks both remaining live
sources and captured originals; no cleanup deletes the last original. Configuration, root and
selector observations repeat around writes.

The model bounds one present or absent record, changed input and independent-backup admission. Compiled fixtures
exercise all four roles and a real process exit after a rename. Apply requires a C compiler on Darwin/Linux. Filesystem syscalls are atomic
model steps. No theorem covers hostile writers between final checks and rename, independent
physical-media failure, provider synchronization or power loss. An uncertain race preserves
both backup and mounted capture for attended recovery. Live retirement needs separate readback.

Refresh [coverage.json](coverage.json), compiled probes and chart after covered changes.
