---
name: module-record-migration
description: Verify Module JSON projection, private staging, first selected activation, readback and Task refresh after changes to authority, ownership or recovery.
---

# Module JSON record migration

Use the [CLI journey](../verify/features/module-record-migration.md) with synthetic
Module trees and a fresh private evidence directory. Never apply a preview to
live coursework for verification.

## Run

From a clean [verified build](../verify/SKILL.md) run the owner once.

```sh
bin/academic-os repo-models --subsystem module-record-migration --output "$fresh"
node --test dist/test/migration/{module-records,record-activation,selected-module-records,context-preview}-cli.test.js
```

Use [the schema](../../../repo-schema.json) for the primary model,
[additional cases](../../../repo-model-cases.json) for the independent flows
and [bindings](coverage.json) for their sources. Match each expected invariant
with its actual TLC trace. For changed flows, render the model with its
registered passing configuration and corresponding view in external scratch
using Pstack statechart. Compare transitions, including refusal and retry.

Replay the affected omission once in disposable compiled output. Require the
relevant assertion to fail, restore the original bytes and rerun. For example,
removing the occupied-target guard in `planModuleJsonRecords` must expose a
candidate under competing authority. A digest mismatch alone proves no behavior.

## Preview and selection

| Boundary | Required observation |
| --- | --- |
| [Preview](chart.mmd) | Seven observations for one record. Exercise all four roles in the CLI, including missing and competing authorities. Read back exact input bytes and ordered Source Map units. |
| [Canonical Definition](definition-preview-chart.mmd) | One legacy source and typed identity. Change either before the closing read. Withhold the projection and preserve unresolved importer citations. |
| [Textbook staging](stage-chart.mmd) | Stop at each retained prefix. `stageTextbookRegister` may resume only an exact prefix. Corruption or a changed source withholds the receipt. |
| [Selected read](selection-chart.mmd) | With one selector and requested role, vary competing heads, hashes, absence and offering. `readMountedRecordSelection` checks authority again before returning. |
| [Offering](offering-chart.mmd) | A mismatched configured term must stop activation and Task publication before a write. |

## First selected activation

[Activation](activation-chart.mmd) covers a single plan under the shared Module
owner. Restart staging after interruption before a plan exists. After staging,
retry only the confirmed plan. In `record-activation-cli.test.js` change YAML
after selector installation. The selector and intent survive both the first
refusal and exact retry. Restoring the original source assertions permits a
receipt without replacing the selector. The omitted closing check must violate
`ReceiptBindsCurrentSource`.

## Updates and recovery

- [Selected records](update-chart.mmd) cover one Definition, Source Map or
  Textbook replacement. Check the expected selector and record digests, retained
  intent and candidate, rename, then complete readback before a receipt.
  Interrupt before and after rename in `selected-record-update-cli.test.js`.
- [Task refresh](task-selection-chart.mmd) starts after a confirmed provider
  change. Drive the selected-store and Tasks CLI fixtures. A stale selector
  leaves the local mirror stale. A fresh pull must recover without another
  provider write. An unchanged pull preserves the selector inode.
- [Workspace completion](workspace-chart.mmd) follows one missing entry.
  Use `learning-workspace-cli.test.js` to check exclusive creation and claims.
  An unclaimed directory needs reconciliation. A linked file can recover only
  through the retained alias. Replace that alias before cleanup and require
  receipt refusal. Preserve custom controls.

## Module Context conversion preview

For a single [Context preview](context-preview-chart.mmd), replace the source
or authority during observation. Check exact UTF-8 coverage, both closing
observations and untouched trees. Use the compiled Context fixture for the
following three stages.

## Typed Context candidate

[Review](context-review-chart.mmd) binds one offering, source and selector.
Drop or overlap a span, replace the file with identical bytes, or supply
approval. Each must refuse. Unresolved spans can remain in a review.
[Record proposals](proposal-chart.mmd) need complete dispositions. Compare
canonical proposal and record digests. Neither stage grants approval.

## Context transition check

[Transition](transition-check-chart.mmd) compares one fresh proposal with one
destination graph. Verify exact decision bodies, scope and supersession,
retained originals and intervals, then reread both sides. Reject changed
inputs even if the first observations matched.

## Archived Context qualification

Use the [archive fixture](../../../test/migration/context-preview-cli.test.ts)
to vary archive membership, detached Definition and reviewed proposal separately.
The [qualification model](archived-context-chart.mmd) checks these three facts
for one request. Keep the independent custody and proposal receipts.

## Copied Source Map readback

The copied reader shares the [selection model](selection-chart.mmd).
Run `npm run learn-runtime:check` and the [Teaching fixtures](../verify/features/teaching.md).
Check the installed helper against selected records and generated controls.
The [consumer chart](consumer-chart.mmd) extends the runtime checks to imports,
exercise selection and cheatsheet discovery. Verify order `10`, `2` and refusal
without legacy fallback when selected data is damaged or explicitly absent.

## Canonical cheatsheet preparation

[Preparation](cheatsheet-readback-chart.mmd) follows one generation through a
source scan. Change a bound materialized input before `revalidate` and require
refusal. A stable scan retains gaps for review.

## Native Terms and Decisions

[Conformance](canonical-context-conformance-chart.mmd) binds Terms and Decisions to a
validated native generation. Archived context remains a read-only migration input. Compare the generated genesis and inspect
fixtures. Keep structural coverage distinct from whole-Module completion.

[Audit and morning planning](selected-audit-chart.mmd) are runtime extensions.
Use `selected-audit-readiness.test.js` with stale YAML and a selector swap.
An unusable Admin ancestor supplies no bytes. Inventory reports missing controls
while a direct read refuses. Inspect the actual session assignment and outcome
before crediting selected maintenance.

These bounds exclude provider atomicity, deployment, academic judgment and
authorization to migrate. Retain live recovery evidence separately.
