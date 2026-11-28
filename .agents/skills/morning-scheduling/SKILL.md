---
name: morning-scheduling
description: Verify morning Module dispatch after changes to concurrency, prelude ordering, session correction or report collection.
---

# Morning Module scheduling

The shared prelude completes before Module sessions start. Independent sessions can use
configured parallel slots. An individual refusal produces evidence and releases its slot.
Repository work and reporting wait for the whole cohort. Reports keep configured order.

## Run

Use [verify](../verify/SKILL.md) with an external fixture root and a compiled checkout.

```sh
node --test dist/test/routine/run-morning-routine.test.js dist/test/config/configuration-boundary.test.js
```

The scheduling fixture holds the first Module, releases the second with a failure, and
proves that the third starts before the first finishes. Require a peak of two, the prelude
first, repository repair after all outcomes and report rows in configured order. A repeated
Module identity runs serially even with a configured value above one.

Use pstack `statechart` on `MorningScheduling.tla`, `normal.cfg` and `view.mjs` with
the [pinned TLC](../seed-ownership/SKILL.md). Compare [chart.mmd](chart.mmd).
`ignore-capacity.cfg` must break `WithinCapacity`. `report-early.cfg` must break
`ReportAfterAllModules`. Restore and rerun the model and compiled check.

## Bounds and source

`runMorningRoutine` awaits the prelude, then calls `runModulePasses`. Each worker consumes
the shared iterator and writes the result into that Module's original position. The worker
awaits the complete session operation, including its correction branch, before starting another.
The controller waits for all workers before repair, purge and reporting.

The model checks three distinct Modules and two active slots. It groups successful,
failed and corrected passes into one terminal outcome. Compiled fixtures check order,
duplicates and the real configuration limits separately. Provider independence and
actual elapsed time need installed or isolated workload measurements.

Maintain [coverage.json](coverage.json), the model and the chart together after source changes.
