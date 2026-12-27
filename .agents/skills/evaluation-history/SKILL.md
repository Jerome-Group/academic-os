---
name: evaluation-history
description: Verify private evaluation-history refreshes and revision-pinned evidence using synthetic profiles.
---

# Evaluation history

Use [verify](../verify/SKILL.md) and the [evaluation history journey](../verify/features/evaluation-history.md).
Run with synthetic profiles and owned external scratch.

```sh
bin/academic-os repo-models --subsystem evaluation-history --output "$new_output"
node --test --test-name-pattern='history refresh publishes only complete profiles and keeps evaluation evidence revision-bound' \
  dist/test/verification/evaluation-history.test.js
```

A profile becomes visible in one transaction after its complete reader stream
passes validation. A failed refresh preserves the last published snapshot and
its as-of watermark. A fresh case requires verified rollout evidence from the
published revision. An existing evaluation retains its exact evidence revision.

[The source reader](../../../scripts/evaluation-source.py) emits the profile end
record. In [the store](../../../scripts/evaluation-history.py), `ingest()` stages
and validates its records. `refresh()` checks the reader exit and publishes the
profile or discards the stage. `candidates()` finds eligible current evidence
and `pin()` records an assessment against a stored revision. Check the
[coverage manifest](coverage.json) against these sources after changes.

`normal.cfg` explores two profiles, two eligible revision identities per
profile and a class for revisions with unavailable evidence. The model allows
one refresh in flight and one pinned case. Both `refresh()` and `pin()`
take SQLite's writer lock with `BEGIN IMMEDIATE`. A new pin can publish
only after the refresh commits or rolls back. The pin admission property
checks the new pin against the independent complete snapshot and the eligible
revision class. Missing, partial and excluded evidence share one class.
The model covers profile isolation, retries, publication and pin preservation.
It abstracts lock queues and timeouts, individual threads and messages,
the transport, watermarks and SQLite crash recovery. Runtime replay uses
generated data.

`publish-interrupted.cfg` must violate `OnlyCompleteProfilesPublish`. The
shortest counterexample publishes a complete profile, starts a second
refresh, then replaces the complete snapshot with incomplete data as that
refresh fails. Replay through the product entry point with a truncated
stream and a clean end followed by reader failure. Verify that the prior
snapshot and an independent profile survive, then refresh successfully and
check that the original case still resolves to its fixed revision.

Use Pstack statechart to regenerate [the chart](chart.mmd) from
`EvaluationHistory.tla` with `chart.cfg` and `view.mjs`. The chart uses one
profile and groups states by refresh phase and whether an evaluation is pinned.
