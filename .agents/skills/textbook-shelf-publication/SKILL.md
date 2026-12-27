---
name: textbook-shelf-publication
description: Verify Textbook Shelf index publication and exact-run reconciliation after changes to the native index exchange, publication journal, preservation or recovery.
---

# Textbook Shelf publication

Reconciliation reports applied only when the proposed index is canonical, the captured original
matches the recorded file and bytes, and the book and root observations agree. A late Owner edit
can leave the proposal canonical while the original needs attention. The capture must be retained.

## Run

Build through [verify](../verify/SKILL.md). Use a supported local fixture filesystem and native
compiler. Run the compiled preservation fixtures with owned external temporary paths.

```sh
node --test --test-name-pattern 'retains a late|reconciles .*failure without a second exchange|freshly reconciles SIGKILL|native cleanup|matching native artifacts|ambiguous compiler output|original listing projection|empty Finder marker' dist/test/textbooks/shelf-preservation-process.test.js
```

Require the uncertain-receipt and process death cases to reconcile exact outcomes, to keep
the original bytes and to fence genuine partial work. A late edit must remain in the capture
and return published-unconfirmed. In an owned compiled copy, admit a changed capture as though
it matched the original. Require the late-edit assertion to fail, restore and rerun.

Run pstack `/statechart` with [ShelfPublication.tla](ShelfPublication.tla), `normal.cfg` and
`view.mjs`. Compare [chart.mmd](chart.mmd). With `ignore-capture.cfg`,
`AppliedBindsObservedPair` must fail.

## Source and bounds

`applyShelfRows` journals exact identities before native exchange. `observeShelfRun` compares
the canonical and captured pair, book metadata and root before it decides; it never calls a
move. Catch-up publishes only the index. Reconciliation still observes any source and final names in
historical journals. The model covers an existing index, a proposal and one uncertain exchange,
with book evidence abstracted as stable, moved or unavailable. The compiled fixtures also cover changed
inodes, raw hashes, the native helper, process signals and preservation under fresh retry.
Process controls verify that compiler cleanup preserves unexpected entries and changed artifacts.
They replay an unversioned journal using its original inventory projection and fence versioned
runs on inventory drift. These controls sit outside the exchange model's bounds.
Check real provider synchronization and filesystem durability independently.

Refresh [coverage.json](coverage.json), the model and chart after covered changes.
