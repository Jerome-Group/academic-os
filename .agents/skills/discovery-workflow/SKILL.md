---
name: discovery-workflow
description: Verify changes to Discovery stages, process bounds, aggregate results, or Coverage and Full test selection.
---

# Discovery workflow

Run Discovery's core and publication stages in sequence under one 1,500-second budget.
The workflow passes only when both checks pass. Record a timeout for any stage the budget
prevents from starting.

## Run

Use [verify](../verify/SKILL.md) to build and prepare private fixture paths.
Run the compiled regression, then the [public Discovery journey](../verify/features/discovery-imports.md).

```sh
node --test --test-name-pattern 'reports every Discovery stage' dist/test/capabilities/workflow-checks.test.js
```

Require both receipts after either staged failure, exit 1, private diagnostics, one visit per
selected fixture, and settled worker PIDs. The controlled clock must give publication only
120 seconds after 1,380 seconds of core time. After 1,500 seconds of core time, require no
publication visit and a zero-duration timeout receipt. Require both receipts and exit 0
after restoration. Inject a publication suite teardown failure after its test passes.
Require a failed publication receipt, exit 1 and the private hook diagnostic. An
expected TODO still allows the restored workflow to pass. For the full journey,
require passed core and publication checks.

Run [DiscoveryWorkflow.tla](DiscoveryWorkflow.tla) with [normal.cfg](normal.cfg) in owned
external scratch. Use Java 21 and the pinned TLC artifact from [seed ownership](../seed-ownership/SKILL.md).
Require `ReliableReport`, `BudgetAdmission`, and deadlock checking to pass. Render [view.mjs](view.mjs) with
pstack `/statechart` and its compatible pinned TLC release. Compare the generated [chart](chart.mmd).

## Failure controls

Run [ignore-earlier-failure.cfg](ignore-earlier-failure.cfg). Require `ReliableReport`
to fail after a failed core check and a passed publication check.
Run [allow-expired-start.cfg](allow-expired-start.cfg). Require `BudgetAdmission`
to fail when publication starts after core exhausts the shared budget.
In a scratch compilation, change the aggregate from every check passing to only
the last check passing. Require the compiled regression to fail on the core failure.
Separately give each Discovery stage a fresh 1,500-second timeout. Require the regression
to fail when publication's scheduled timeout exceeds the remaining budget.
Restore the source, rebuild, and rerun the regression and normal model.

## Coverage and Full

Run the compiled profile regression in [workflow-checks.test.ts](../../../test/capabilities/workflow-checks.test.ts).
Require Coverage to invoke the focused evidence check, propagate failure, and pass after restoration.
Require Full to retain its full-inventory check.

The [compiled test selector](../../../scripts/check-contract-rule-coverage.mjs) limits Coverage
to files that directly import the compiled rule-evidence recorder. Full runs the entire
compiled test inventory. The [evidence assertion](../../../test/support/rule-evidence.ts)
independently requires the exact expected module and deterministic research rule IDs.

Run [CoverageSelection.tla](CoverageSelection.tla) with [coverage-normal.cfg](coverage-normal.cfg)
under the same pinned TLC toolchain. Require `CoverageSelectsProducers`, `FullRetainsInventory`,
`PassRequiresExactEvidence`, and deadlock checking to pass. Render with
[coverage-view.mjs](coverage-view.mjs) and compare the resulting [chart](coverage-chart.mmd).
Run [coverage-drop-producer.cfg](coverage-drop-producer.cfg) and require
`CoverageSelectsProducers` to fail immediately after selection. Run
[coverage-narrow-full.cfg](coverage-narrow-full.cfg) and require
`FullRetainsInventory` to fail at the same step.

The model covers two evidence producers, one unrelated test, and sets of observed rule IDs.
The compiled profile regression checks dispatch. The Coverage and Full command receipts
check the real inventory and evidence, including the marker parser and rule registries.

Run the compiled "gives every Full stage its own deadline" case. Require a real
fixture timeout for rule coverage, the complete ordered check list after that
timeout, full seed and cheatsheet windows, and an ordinary successful retry.
The standalone Formal fixture must observe the same 45-minute guard deadline for Seed.
Read back the retained report for both outcomes. The repair adapter starts Full only
when its separately bounded bootstrap build passes. The Full process gets the sum
of all full-profile stage budgets plus its settlement allowance.

Run [FullStageDeadlines.tla](FullStageDeadlines.tla) with `full-deadlines.cfg`.
Compare [full-deadlines-chart.mmd](full-deadlines-chart.mmd). With
`full-shared-deadline.cfg`, require starvation counterexamples for seed verification
and the cheatsheet journey. The model represents one sequential run with a
single unit of previously shared time. It abstracts the earlier short checks,
child exit status, wall clock and process teardown. The compiled case measures
the actual scheduled deadlines and supplies a controlled elapsed clock.

## Source and bounds

`runWorkflowChecks` reads a monotonic deadline before each stage. `observeProcess` records
child closure. `runCapabilitiesCommand` reports both stages and derives the exit status.
The model covers two stages with four child outcomes and two units of shared budget.
The compiled fixtures check the timer values, selected files, and process teardown.
Native test coverage and operating-system scheduling require the full journey.

Check [coverage.json](coverage.json) before using the proof. After covered source changes,
replay the model and compiled checks, regenerate the chart, and refresh the binding.
