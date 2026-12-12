---
name: control-publication
description: Check generated control publication, native host policy and native copy admission after changes to account resolution, owner lifetime, claims, ledger replay, expected heads, receipts, CLI, MCP or standalone packages.
---

# Check control publication

A selected control generation must have complete immutable bytes and physically owned, durably ordered publication evidence.
A broken claim, missing parent barrier or early owner release can admit unrelated bytes or acknowledge incomplete publication.

## Run

Use Node 24 or later, installed dependencies, Darwin, the Node N-API headers and Apple clang.
Use Java 21 through `JAVA` or the runner's Homebrew Java 21 default.
Run from a clean committed checkout.

```sh
npm run control-publication:check
```

Put `TMPDIR`, `TMP`, `TEMP` and `SQLITE_TMPDIR` on the same supported private filesystem.
Keep Darwin fixtures with their binaries at their original paths. Inspect SQLite sidecars by
metadata only. Preserve links and FIFOs without following or opening them. Use only synthetic
fixed anchors. Keep live accounts, providers and academic folders out of the run.

Choose a separate log root with `-- --evidence-parent /absolute/private/directory`.
Require a guarded `passed` result in `results.json`. Inspect each failed child log, fixture
receipt and fault marker. A `bug` result preserves a current-code counterexample.
Use the process-group observations at exit. A later PID lookup can identify a new process.

## Scope

[Coverage](coverage.md) maps the model bounds to runtime observations.
[Source navigation](code-model-map.json) connects properties to code.
[Bindings](coverage.json) distinguish current guarded inputs from historical proof.
Use the [publication journey](../verify/features/controls-publication.md) to exercise
the CLI, Operations, produced and extracted releases and the installed catalog.

| Important flow | Compare with compiled behavior |
| --- | --- |
| [Selection and settlement](chart.mmd) | Keep the caller expectation separate from the observed head. Stale expectations must refuse before selection. Require readback and a retained receipt before settlement. |
| [Native copy](native-copy-chart.mmd) and [receipt](native-receipt-chart.mmd) | Check orphan retention, capacity before staging, both parent barriers, owner release and physical payload readback on retry. An unclaimed slot must survive. A renamed claimed receipt keeps its inode. |
| [Generated candidate](external-catalog-generated-genesis-chart.mmd) | Bind source, empty target and ledger prefix through interrupted create and cold recovery. |
| [Named placement](external-catalog-named-placement-chart.mmd) | Match raw donor paths and signed order before promotion. A changed Finder archive after staging must preserve the durable prefix. |
| [Initial Contract 9](generated-contract9-genesis-chart.mmd) | Compare owned evidence, settled placements, selected immutable bytes, cold replay and the successor. Check refusals leave the ledger unchanged. |

The model assumes admitted payloads, filesystem and kernel behavior. Recheck physical
custody, descriptor limits, actual ledger widths, process settlement and same-volume
space estimates in the fixtures. A point-in-time forecast cannot guarantee completion.
Use [Module activity](../verify/features/module-activity.md) for content transitions.

## Maintain

1. Compare the affected writers and fixtures with `guardedRun`. Check source symbols and
   occurrences in the navigation map. Keep claim appends, native calls and barriers separate.
2. Use the pinned offline TLC and [registered cases](../../../repo-model-cases.json).
   Check the affected chart against the executed model with Pstack statechart. Replay each
   changed failure and recovery through the product. Keep traces and actual byte observations.
3. Run the ordinary command with `-- --candidate-revision <full-clean-HEAD>` after updating
   input hashes. Record the revision only after the guarded result and the source map agree.
   Run the ordinary command from the clean verification commit.

For a drift diagnosis only, add `--model-only --current-only` to the candidate command.
The incomplete result exits nonzero. For Java launch changes run
`node --test .agents/skills/control-publication/java-launch.test.mjs` from a clean checkout.
