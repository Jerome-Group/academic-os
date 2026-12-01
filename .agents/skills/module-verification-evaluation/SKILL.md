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
The fixed checker cases bind the frozen recipe, source and run sequence.
Read the command transcripts, direct imports, compiled artifact and theorem
extraction. Verify the valid case's separate correspondence and the negative
cases' exact diagnostics after replacing their observed scratch path.

Run pstack `/statechart` for [EvaluationInvocation.tla](EvaluationInvocation.tla) with
`normal.cfg` and `view.mjs`. Compare [chart.mmd](chart.mmd). `circular-reads.cfg` must
deadlock at the prepared launch. `ignore-context-identity.cfg` must violate
`VerifiedContextMatchesLaunch`. `ignore-receipt-closure.cfg` must violate
`VerifiedReceiptHasExactClosure`.
The outcome-only control in `ignore-checker-evidence.cfg` must violate
`VerifiedCheckerEvidenceMatchesFreeze`.

In an isolated checkout, bypass each comparison and rebuild. Require the named fixtures to fail.

| Comparison | Fixtures |
| --- | --- |
| `context-invocation-identity` | Wrong context identity |
| `evaluated-kit-files` | Kit file binding and order |
| `requireExactBindingMultiset` | Unrelated reference and all three contradictory indexes |
| `requireCheckerEvidence` | Outcome-only report, wrong source, recipe or sequence, retained import/stderr/artifact substitutions, changed diagnostic or statement and substituted correspondence |

Restore the exact source and rerun the compiled workflow.
Refresh [coverage.json](coverage.json) after the chart, refusal and restored pass agree.

## Bounds

`prepareEvaluationInvocation` derives the identity after checking the case, fresh context,
sequence, reviewer configuration, kit and runtime. `readCompletedInvocation` checks the
rederived identity and binds the completed raw bytes. `requireTrialContext` checks that the
context reports the launch identity, exact response, reads and separate derivation.

The model bounds one frozen launch, two context identities, two receipt-closure
outcomes and a bound or outcome-only checker set.
It abstracts hashing as exact binding equality and treats exercised kits, ordered kit files,
reference multiplicity, indexes and retained raw inputs as one receipt-closure condition.
The compiled fixture covers all 24 frozen cases and three mechanical checker records.
Platform isolation, real checker execution, reviewer independence and semantic
evaluation require their own evidence.

## Installed custody

Run [EvaluationCustody.tla](EvaluationCustody.tla) with `custody.cfg`.
Run `custody-ignore-release.cfg` and `custody-ignore-selector.cfg` and require
each to violate `AcceptedQualifiedSnapshot`. The model uses two release and
selector identities and allows either to change between the command's reads.
The compiled status fixture replaces each identity during evidence validation.
Use the private-file control in `custody-ignore-file.cfg` to violate
`AcceptedPrivateFile`. Verify the compiled reader refuses same-byte hard links
and a same-byte replacement at the opened path. Restore ordinary private files
and require the original accepted result.
Acceptance describes the checked observations of that invocation.
