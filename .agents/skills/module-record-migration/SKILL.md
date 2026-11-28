---
name: module-record-migration
description: Verify Module JSON conversion and private Textbook Register staging after changes to projection, path observation, ownership, or recovery.
---

# Module JSON record migration

A conversion candidate needs one supported YAML source and an unused destination.
Returning a candidate when another destination or canonical selector exists can give later tooling two authorities.

## Preview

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

## Private Textbook Register staging

Run `node --test dist/test/migration/textbook-stage-cli.test.js`. The fixture drives
`migration stage-textbook` with the preview digests and reads the artifacts independently.
Require the original YAML bytes and annotations, all extraction fields, extraction order,
canonical JSON bytes and private receipt to match. Repeat the command and check that it reuses
the saved file. Require refusal for an unsafe stage, stale source, invalid extraction and
conflicting staged records. The fixture interrupts a real child after it saves the original
and checks that the next invocation completes the same stage.

Run pstack `/statechart` on [TextbookStage.tla](TextbookStage.tla) with
`stage.cfg` and `stage-view.mjs` in owned external scratch. Require all invariants and
deadlock checking to pass. Compare the output with [stage-chart.mmd](stage-chart.mmd).
Run `stage-ignore-source.cfg` and `stage-skip-candidate.cfg` and require
`ReceiptBindsCurrentSource` and `ReceiptHasEveryArtifact` to fail, respectively.
In scratch, remove the pre-receipt `observeSource` call, rebuild and run the fixture named
“withholds the receipt”. Require the assertion that the receipt is absent to fail.
Restore the source and rerun the compiled fixture and both normal models.

| Stage step | Product code |
| --- | --- |
| Inspect and claim ownership | `stageTextbookRegister` binds source and candidate hashes, validates extraction shape and the private directory, and calls `withJournalMutationOwner`. |
| Retain payload and recover | `verifyStageFiles` requires an exact prefix. `writeStageFile` installs each record under the owner, then the caller syncs the directory. |
| Return receipt | `stageTextbookRegister` observes the source before writing the receipt and reads back the full artifact set before returning. |

The model checks one request with interrupted retries, a protected destination scope and sources
that can become stale or compete with JSON. It abstracts the hash, file-system ownership,
and durability primitives. The process fixture checks a killed child and a source change
between candidate and receipt. Staging writes private evidence only. Module activation and
eventual recovery from a machine or filesystem failure require separate checks.

Compare [coverage.json](coverage.json) with the named Git blobs before using the result.
The commit introducing the binding records the verified version. Refresh the bindings,
runtime proof, model and chart together. Use pstack `/maintain-formal-verification-skill` for stale proof.

## Selected record readback

Run `node --test dist/test/migration/selected-module-records-cli.test.js`. Verify the same
authority, digests and ordered Source Map units through the compiled command and configured
MCP dispatcher. Require refusals for damaged bytes, wrong role or offering, competing
selectors and a selector replaced during the read. A configured MCP target must refuse a
selector and Definition that agree with each other but declare the wrong semester. The
explicit-root CLI checks agreement within the pair.

Use pstack `/statechart` on [RecordSelection.tla](RecordSelection.tla) with `selection.cfg`
and `selection-view.mjs`. Reproduce [selection-chart.mmd](selection-chart.mmd).
`selection-ignore-change.cfg` must violate `SelectorMustStayCurrent`.
`selection-ignore-term.cfg` must violate `ConfiguredTermMustMatch`. In a scratch product
copy, remove the final authority reread or configured-term comparison and rebuild. The
corresponding fixture must fail. Restore the checks and rerun.

| Selection step | Product behavior |
| --- | --- |
| Observe authorities | `readRecordAuthority` checks both selector paths and diagnoses competing or unreadable records before a fallback is reported. |
| Bind offering | `readMountedRecordSelection` checks the selector term against the configured target term when supplied. |
| Read selected hashes | `readSelectedModuleRecords` verifies the canonical envelope bytes, exact requested role, definition identity and relevant validators. |
| Confirm | `readMountedRecordSelection` rereads both selector paths and returns only under the original selector digest. |

The model abstracts hash equality and individual record verification. It covers one observation
and one possible selector change. The process fixtures check exact bytes and declaration order.
Installed consumer compatibility, selector publication and Task refresh require their own
compiled and live readback.
