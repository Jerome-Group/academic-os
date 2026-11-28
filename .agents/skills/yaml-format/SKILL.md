---
name: yaml-format
description: Verify the repository formatter after changing YAML normalization, file selection, or the package format commands.
---

# Repository YAML formatting

Validate every YAML file before applying the first rewrite. A late parse error or a change to the
organisation workflow must leave earlier files available in their original form.

## Run

Follow [verify](../verify/SKILL.md) for the build and external scratch and evidence paths.

```sh
node --test dist/test/capabilities/yaml-format.test.js
npm run format:check
```

The process fixture uses a disposable Git tree. It checks comments, mapping order, an exact large
integer, repeat formatting, an ignored file, malformed YAML, and the organisation workflow.
Retain the process result and compare the fixture's bytes before and after each refusal.

Copy the model, configurations and view to owned external scratch.
Use pstack `/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temporary files and PerfData disabled.
Require each invariant and the deadlock check to pass. Compare its chart with [chart.mmd](chart.mmd).

## Failure controls

Run the model with `write-early.cfg`. `WritesRequireValidation` and `RefusalPreservesEarlierFile`
must fail. The second trace changes the first file before refusing the batch.
In a scratch copy of `main`, apply each planned file immediately inside the planning loop in
`--write` mode. The process fixture must detect a formatting change before its late parse error.
Restore the code and rerun the fixture and normal model.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `PlanFirstFile`, `ValidateRest` | `main` loops through `plan` for every candidate. `plan` validates the source, round trip and workflow ownership. |
| `ApplyBatch` | The second loop calls `apply` for each validated rewrite. |

The model covers one editable file followed by a valid file, malformed file, or managed workflow
with drift. The chart omits terminal self-loops. Byte round trips and convergence come from the
process fixture. The model leaves out host interruption, parsing internals, and other writers.

Compare the repository [source blobs](coverage.json) before relying on the proof. The Git commit
introducing the binding records the verified version. Refresh the bindings, runtime proof,
model and chart together. Use pstack `/maintain-formal-verification-skill` for stale proof.
