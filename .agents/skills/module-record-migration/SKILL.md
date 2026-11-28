---
name: module-record-migration
description: Check the Module JSON conversion preview after changes to supported records, format, path observation, or destination refusal.
---

# Module JSON record preview

A conversion candidate needs one supported YAML source and an unused destination.
Returning a candidate when another destination or canonical selector exists can give later tooling two authorities.

## Run

Follow [verify](../verify/SKILL.md) for the build and external scratch and evidence paths.
Drive the actual CLI through its fixture.

```sh
node --test dist/test/migration/module-records-cli.test.js
```

Check the independently specified source and candidate digests, numeric-looking unit declaration
order, repeat output, untouched inputs, missing controls, and refusal cases.

Copy the TLA+ model, configurations, and view into owned external scratch. Use pstack
`/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temp and PerfData disabled.
Require all invariants and deadlock checking to pass. Compare the chart with [chart.mmd](chart.mmd).

## Failure controls

Run the model with `ignore-destination.cfg`. The source-authority and existing-target invariants
must fail. The shortest path sees both files and returns a candidate anyway.
In a scratch copy of `planModuleJsonRecords`, remove the target-presence refusal. Build and rerun the
compiled fixture. The ambiguous-target assertion must fail even though the next refusal still occurs.
Restore the original code and rerun the fixture and normal model.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `ObservePaths` | `runMigrationRecordsCommand` calls `observeControlFiles` for the exact preview paths. |
| `PreviewRecord` | `planModuleJsonRecords` checks competing paths and calls `projectModuleRecord` only for the observed YAML bytes. |
| `Done` | The command prints the preview and exits. |

TLC checks seven observation categories for one record. The chart omits terminal loops.
The compiled fixture checks all four record types and observes the overall Module result.
This is a read-only preview. It leaves concurrent snapshot, approval, application, interruption,
rollback, domain authority, and provider parity to later migration verification.

Compare [coverage.json](coverage.json) with the named Git blobs before using the result.
The commit introducing the binding records the verified version. Refresh the bindings,
runtime proof, model and chart together. Use pstack `/maintain-formal-verification-skill` for stale proof.
