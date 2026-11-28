---
name: maintenance-curation
description: Check the morning curation handoff after changes to the observer, work order, prompt, or independent postflight.
---

# Morning curation handoff

New arrivals and missing placed files must stay visible when many historical sources are absent.
A daily session can spend its time repeating the historical inventory while an arrival goes unplaced.

## Run

Use the project [verify skill](../verify/SKILL.md) to build and set external scratch and evidence paths.
Run the compiled Module-session fixtures from the repository root.

```sh
node --test dist/test/routine/codex-module-session.test.js
```

Require both bulk cases, the single missing source, and the missing derived output cases to pass.
The fixtures read the private work order, the actual session arguments, and independent postflight output.

Copy `CurationHandoff.tla`, both configurations, and `view.mjs` to owned external scratch.
Use pstack `/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temp and PerfData disabled.
Read the report and compare its chart with [chart.mmd](chart.mmd).
Require every invariant and deadlock check to pass.

## Failure controls

Run the same model with `retain-bulk.cfg`. It must fail `BulkRemainsObservation` and
`ActionableOverflowExact`. The shortest path observes the bulk absence, then includes it in the daily work order.

In a scratch copy of `curationWorkOrder`, always return the observation with a zero bulk count.
Build and run the same Module-session fixtures. Both bulk cases must fail.
Restore the source, rebuild, and confirm the fixtures and unmodified model pass again.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `ObserveModule` | `observeMaintenanceCuration` prioritizes current items and caps the observation at 100. |
| `PrepareDailyWorkOrder` | `curationWorkOrder` keeps current items and adjusts overflow when it withholds bulk paths. |
| `Done` | `codex-module-session.ts` persists the work order, then dispatches the same data with `morningSessionPrompt`. |

TLC checks zero through four current items and historical absences against a two-item budget.
The compiled fixtures exercise the production budget with 150 historical absences and one or 101 current arrivals.
The model covers the handoff counts, with current item kinds grouped together. The chart omits terminal self-loops.
Model judgment, file placement, provider completeness, and enforcement of withdrawal decisions require separate evidence.

Compare [coverage.json](coverage.json) with the named Git blobs before relying on this proof.
The Git commit introducing the binding records the verified version. Refresh the bindings, runtime proof,
model, and chart together after covered changes. Use pstack `/maintain-formal-verification-skill` for stale proof.
