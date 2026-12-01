---
name: repository-repair-admission
description: Check detached baseline and mutable repair admission after changes to repository snapshot, repair dispatch, or publication resume.
---

# Repository repair admission

A clean detached release may check an isolated candidate at freshly fetched `origin/main`.
Full repair needs a mutable `main` checkout because rollout advances and rebuilds that checkout.
A detached release with failing checks stops before issue creation, model dispatch or publication.
Existing publication resume also requires a mutable checkout and retains its original receipt on refusal.
An unavailable resume observation retains the same receipt and identifiers for the next attempt.

## Run

Follow the project [verify skill](../verify/SKILL.md) for external storage, build and fresh health.
Use Java 21 through `JAVA`, with an external `java.io.tmpdir` and PerfData disabled.
The runner enforces those runtime settings, checks the Java version and uses the checksum-pinned TLC
from [seed ownership](../seed-ownership/SKILL.md).

```sh
node --test dist/test/routine/repository-repair-checkout.test.js
node --test dist/test/cli/routine-morning-cli.test.js dist/test/config/configuration-boundary.test.js
node .agents/skills/repository-repair-admission/run.mjs
```

Require every compiled fixture, exact [source binding](coverage.json), both normal models,
their deliberate counterexamples and restored runs. Read the retained `results.json`
and six TLC logs at their original external paths.
The maintenance workflow selects the compiled fixture through its routine test area.
Its binding assertion requires this formal record to match the tested implementation.

Use pstack statechart on `RepositoryRepairAdmission.tla`, `normal.cfg` and `view.mjs` in external
scratch. Repeat with `detached-repair.cfg`. Compare the normal chart with [chart.mmd](chart.mmd).
The deliberate path is observed clean detached checkout, isolated candidate, failed baseline,
repair authorization. It must violate `DetachedBaselineNeverRepairs` before any repair effect.

Replay that path by temporarily bypassing only the controller's `snapshot.baselineOnly` refusal
in an owned scratch checkout. Recompile and run the isolated candidate fixture; require its
expected detached refusal to fail. Restore source, recompile and require the same fixture to pass.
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
healthy/failed baseline, and a fresh run or pending publication. Pending publication considers
main and detached only. The CLI resolves the configured absolute `repositoryCheckout` or its own
release location before the first model step. The compiled CLI fixture observes the configured
path for scheduled and direct check-only runs. Modules-only runs omit the repository step. `Observe` maps to `snapshot` and
the controller's publication-resume guard;
`ResumeUnavailable` maps to a failed snapshot read before the existing checkpoint can change;
`Check` maps to owned candidate creation/checking; `Authorize` maps to the detached refusal;
`Mutate` abstracts issue/model/publication effects or existing protected publication resume.
Terminal self-loops are omitted from the chart.

Git observations and the effect gate are atomic model steps. Actual linked-worktree fixtures
supply clean/stale/dirty/non-main behavior and read back both original worktrees. Checks are
synthetic, while candidate creation uses real Git and npm. This model does not prove concurrent
Git mutation, check quality, protected GitHub delivery, sandboxing or service deployment.
The mutable resume route retains its reconciliation and rollout preconditions. Verify the actual
dedicated checkout and versioned service installation separately from the compiled fixture.

Refresh source hashes, model/chart and compiled mutation evidence together after covered changes.
