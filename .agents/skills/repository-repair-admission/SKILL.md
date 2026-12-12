---
name: repository-repair-admission
description: Check detached baseline and mutable repair admission after changes to repository snapshot, repair dispatch, or publication resume.
---

# Repository repair admission

A clean detached release may check an isolated candidate at freshly fetched `origin/main`.
Full repair needs a mutable `main` checkout because rollout advances and rebuilds that checkout.
A detached release with failing checks stops before issue creation, model dispatch or publication.
Existing publication resume also requires a mutable checkout and retains its original receipt on refusal.
A timeout, unavailable stage or signal inside Full blocks dispatch even when the wrapper exits 1.
Retain the nested result with the private baseline.
An unavailable resume observation retains the same receipt and identifiers for the next attempt.

## Run

Follow the project [verify skill](../verify/SKILL.md) for external storage, build and fresh health.
Use Java 21 through `JAVA`, with an external `java.io.tmpdir` and PerfData disabled.
The runner enforces those runtime settings, checks the Java version and uses the checksum-pinned TLC
from [seed ownership](../seed-ownership/SKILL.md).

```sh
node --test dist/test/routine/repository-repair-checkout.test.js
node --test dist/test/routine/run-morning-routine.test.js dist/test/config/configuration-boundary.test.js
node .agents/skills/repository-repair-admission/run.mjs
```

Require every compiled fixture, exact [source binding](coverage.json), all normal models,
their deliberate counterexamples and restored runs. Read the retained `results.json`
and TLC logs at their original external paths.
The scheduled adapter fixture uses an isolated repository and a synthetic sandbox executable.
Require a failed bootstrap and a timed-out bootstrap to stop before Full. On retry, check
both process deadlines, retained logs, all Full stages and candidate cleanup.
For a failed Full run, require `full-check-diagnostics.json` in private baseline evidence.
Compare its public check summaries with `check.log` and verify that the original rule-coverage
output survives an early failure followed by more than 16 KiB of output. The fixture checks that
the controller runs Full once, reports missing or truncated diagnostics as incomplete, and keeps raw
output out of the public result.
Run [FullDiagnostics.tla](FullDiagnostics.tla) with [full-diagnostics.cfg](full-diagnostics.cfg)
and [full-diagnostics-view.mjs](full-diagnostics-view.mjs). Compare the
[chart](full-diagnostics-chart.mmd). The other Full diagnostics configurations exercise an extra
invocation, a receipt for a different report, and public raw output. Each must violate its
corresponding invariant. The model bounds one Full run and four failure receipt conditions.
It abstracts report identity as equality and excludes filesystem races.
The compiled fixture exercises capture, status, output visibility and process count through the
actual adapter and CLI.
The maintenance workflow selects the compiled fixture through its routine test area.
Its binding assertion requires this formal record to match the tested implementation.

Use pstack statechart on `RepositoryRepairAdmission.tla`, `normal.cfg` and `view.mjs` in external
scratch. Repeat with `detached-repair.cfg` and `interrupted-repair.cfg`. Compare the normal chart with [chart.mmd](chart.mmd).
The deliberate path is observed clean detached checkout, isolated candidate, failed baseline,
repair authorization. It must violate `DetachedBaselineNeverRepairs` before any repair effect.

Replay that path by temporarily bypassing only the controller's `snapshot.baselineOnly` refusal
in an owned scratch checkout. Recompile and run the isolated candidate fixture; require its
expected detached refusal to fail. Restore source, recompile and require the same fixture to pass.

The interrupted control treats a null exit as an ordinary failure. It must violate
`InterruptedBaselineNeverRepairs` at repair authorization. The compiled controller fixture
requires `checks-interrupted`, a private receipt and no issue or worker call. It covers
incomplete diagnostics in check-only mode and verifies that a completed retry can repair.
A binding mismatch alone is not a successful product mutation control.

Run pstack statechart on [DedicatedCheckout.tla](DedicatedCheckout.tla) with
[tracking.cfg](tracking.cfg) and [tracking-view.mjs](tracking-view.mjs). Compare
[tracking-chart.mmd](tracking-chart.mmd). [tracking-ignore-authority.cfg](tracking-ignore-authority.cfg)
must violate `AdvanceRequiresDedicatedFreshMain`.
In a scratch compiled copy, grant the snapshot fast-forward permission during check-only.
The compiled fixture must fail because the dedicated checkout moves. Restore the command and rerun.

The checkout model chooses one route, checkout type and Git observation. It binds
`Advance` to the adapter's fast-forward-only merge and postcondition checks.
The controller grants permission only when the caller configured a dedicated checkout
and has reached the fresh repair path. The fixture reads back the origin commit, both
checkout heads, preserved local work and the retained advance receipt. The model treats
the Git operation as atomic. The dedicated checkout assumes exclusive cooperating writers.

## Bounds and source mapping

The finite model chooses main, detached or mutable feature branch; clean/dirty, current/stale,
passed, failed or interrupted baseline (wrapper or child), and a fresh run or pending publication. Pending publication considers
main and detached only. The CLI resolves the configured absolute `repositoryCheckout` or its own
release location before the first model step. The compiled CLI fixture observes the configured
path for scheduled and direct check-only runs. Modules-only runs omit the repository step. `Observe` maps to `snapshot` and
the controller's publication-resume guard;
`ResumeUnavailable` maps to a failed snapshot read before the existing checkpoint can change;
`Check` maps to owned candidate creation/checking and `retainFullCheckDiagnostics` and interrupted-check refusal; `Authorize` maps to the detached refusal;
`Mutate` abstracts issue/model/publication effects or existing protected publication resume.
Terminal self-loops are omitted from the chart.

Git observations and the effect gate are atomic model steps. Actual linked-worktree fixtures
supply clean/stale/dirty/non-main behavior and read back both original worktrees. Checks are
synthetic, while candidate creation uses real Git and npm. This model does not prove concurrent
Git mutation, check quality, protected GitHub delivery, sandboxing or service deployment.
The mutable resume route retains its reconciliation and rollout preconditions. Verify the actual
dedicated checkout and versioned service installation separately from the compiled fixture.

Refresh source hashes, model/chart and compiled mutation evidence together after covered changes.

## Protected merge admission

Run the built policy observer, controller and conclusion fixtures.

```sh
node --test dist/test/routine/repository-repair-protected-merge.test.js \
  dist/test/routine/repository-repair.test.js \
  dist/test/routine/repository-repair-conclusion.test.js
```

The observer reads GitHub's active rules for this repository's protected `main`, with matching
PR, base and head observations. Classic branch protection must be explicitly disabled.
It binds the rules digest and requires successful exact-head checks for every
configured hosted context, with check-run provenance where configured. A
protected ruleset can have zero hosted checks. The controller runs the
sandboxed portable repository proof and re-observes authority before squash.
Failed proof, selected native cases, unknown rules, partial results and moved
authority retain the published repair. The operator supplies any required native
proof through the ordinary protected landing command. The provider still
decides the protected squash merge.

Run the model [ProtectedMergeAdmission.tla](ProtectedMergeAdmission.tla) with
[protected-merge.cfg](protected-merge.cfg) and compare [its chart](protected-merge-chart.mmd).
The negative configurations separately violate `MergeRequiresObservedPolicy`,
`MergeRequiresRequiredChecks` and `MergeRequiresLocalProof`. Compiled cases
exercise a changed policy, missing or failed hosted contexts, zero contexts,
failed local proof and native proof handoff. Replay the affected checks after
restoring the normal gates.

The model bounds one admission of a previously published repair and one observed discrepancy.
It abstracts GitHub reads and merges. Compiled fixtures check fixed repository scope,
pagination, unavailable policy, local receipt reuse, and exact head and base binding.
The protected provider remains responsible for changes after the final observation.
