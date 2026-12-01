---
name: module-verification-evaluation
description: Check frozen Module evaluation evidence after changes to invocation identity, exact retained bytes, context, reads or receipt acceptance.
---

# Frozen Module evaluation evidence

Tool reads and context bind the validated pre-run identity. The completed invocation binds the
exact response, reads, context and separate derivation. The scorer binds the completed bytes.

Run the [compiled workflow](../verify/features/module-verification.md). Confirm that the
positive fixture constructs the reads and context before encoding the completed invocation.
Require refusal of the substituted context identity, changed launch authority, stale score,
unexercised kit, missing input bytes and contradictory receipt indexes. Require each evaluated
kit's canonical manifest to bind the accepted runtime and exact ordered files. Require the
reference index to preserve each frozen binding's multiplicity, including shared references.

Run pstack `/statechart` for [EvaluationInvocation.tla](EvaluationInvocation.tla) with
`normal.cfg` and `view.mjs`. Compare [chart.mmd](chart.mmd). `circular-reads.cfg` must
deadlock at the prepared launch. `ignore-context-identity.cfg` must violate
`VerifiedContextMatchesLaunch`. `ignore-receipt-closure.cfg` must violate
`VerifiedReceiptHasExactClosure`.

In an isolated checkout, bypass each comparison and rebuild. Require the named fixtures to fail.

| Comparison | Fixtures |
| --- | --- |
| `context-invocation-identity` | Wrong context identity |
| `evaluated-kit-files` | Kit file binding and order |
| `requireExactBindingMultiset` | Unrelated reference and all three contradictory indexes |

Restore the exact source and rerun the compiled workflow.
Refresh [coverage.json](coverage.json) after the chart, refusal and restored pass agree.

## Bounds

`prepareEvaluationInvocation` derives the identity after checking the case, fresh context,
sequence, reviewer configuration, kit and runtime. `readCompletedInvocation` checks the
rederived identity and binds the completed raw bytes. `requireTrialContext` checks that the
context reports the launch identity, exact response, reads and separate derivation.

The model bounds one frozen launch, two context identities and two receipt-closure outcomes.
It abstracts hashing as exact binding equality and treats exercised kits, ordered kit files,
reference multiplicity, indexes and retained raw inputs as one receipt-closure condition.
The compiled fixture covers all 24 frozen cases and three synthetic checker records.
Platform isolation, real reviewer independence and semantic evaluation remain outside this proof.
