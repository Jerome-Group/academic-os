---
name: module-verification-run
description: Verify exact run admission, scoped private owner allocation, bounded child settlement and proof readback.
---

# Owned verification run

Follow [the Module verification feature](../verify/features/module-verification.md).
Use a fixed synthetic runtime and an exclusive evidence parent on verified external
storage. Check the actual CLI and loopback Operations responses. Compare the run
root and evidence files with the returned proof. Review process identities after
the child and parent close. Stale or untrusted input refuses before reservation.

Run pstack statechart on `VerificationRun.tla` with `normal.cfg` and `view.mjs`.
Require the admission, worker settlement and interruption invariants to pass
with deadlock checking. Compare `chart.mmd`.
The admission bypass must violate `ClaimRequiresAdmission`. Ignoring fixed owner scope must violate `ClaimRequiresMatchingOwner`. Keeping a child live
must violate `ReadBackRequiresDrain`. Restore the normal configuration and rerun.

`admitVerificationRun` binds the exact recompilation before `VerificationRunOwner`
reserves a claim. The host acquires the exact current published selection
before checking the retained kit. Acquired runs require the distinct fixed
owner and exclude the actual publication root. Portable and Operations drives
retain their synthetic-only authority. The owner rejects protected roots. The process observer signals
the worker group and waits for direct-child closure before scratch removal. Check
group absence independently after each response. The run reads back retained
evidence and the teardown record before reporting success.

An error after reservation returns the claim digest and the interruption receipt
binding if the owner can write and read it back. Verify a null receipt against the
private owner before retries. Parent termination can interrupt receipt recording.
Check incomplete owner directories after a reservation failure before a claim
could be read back.

Read a completed run with the retained-run command documented in the feature
guide. Supply its original fixed-owner directory and exact claim and proof
digests. Compare the on-disk evidence with the bound proof and evidence index.
Refuse foreign, changed, escaped or interrupted evidence and unsettled scratch.
Evidence files must remain private, singly linked and on the owner volume.
The verifier checks file identities again after the read. It observes a
directory over time without claiming an atomic filesystem snapshot.
The receipt reports recorded teardown without a fresh process observation.

Run pstack statechart on `RetainedRun.tla` with `retained.cfg` and
`retained-view.mjs`. Compare `retained-chart.mmd`. Each matching bypass must
violate `VerifiedOwned`, `VerifiedExact` or `VerifiedSettled`. Restore the normal
configuration and rerun. The model abstracts path equality, content verification
and settlement. The compiled retained-run journey exercises the actual owner and
files.

Inspect accepted contexts with the retained-run command and
`--review-contexts`. The installation's fixed review custody owns the
manifest. Require the exact retained request, claim, proof and same release.
Check the response target and the exact context, permitted reads, separate
derivation and coordinator judgment bindings.

Run pstack statechart on `ReviewContexts.tla` with `review-contexts.cfg`,
`review-contexts-view.mjs` and `review-contexts-chart.mmd`. Each bypass must
violate the corresponding owner, tuple or run invariant. Restore the normal
configuration. The model abstracts a single context and original request.
The compiled fixture checks wrong-run and replaced-proof refusal, missing
fixed custody, conflicting identities, invented reads and judgment refusal.
The coordinator remains responsible for genuine reviewer context separation
and the substance of the derivation.

Inspect isolated candidate readiness with the retained-run command and
`--candidate-readiness`. Recompile the exact retained snapshot using the fixed
fixture and release. Require complete observed results, accepted individual
context for each review request, and the accepted evaluation for the same kit
and release. Exercise qualitative and provisional assessments, missing numeric
allocations and the unavailable ordinary formal check. Refuse invalid estimate
arithmetic and review citations or rubric decisions outside the exact request.

Run pstack statechart on `CandidateReadiness.tla` with `readiness.cfg`,
`readiness-view.mjs` and `readiness-chart.mmd`. Each bypass must violate the
corresponding run, coverage, evaluation, separate review or strength invariant.
Restore the normal configuration and rerun. The model treats each prerequisite
as a Boolean observation. Use the compiled command to check real byte bindings
and acceptance custody.

For a mathematical formal-artifact requirement, use the fixed ordinary
checker custody described in the feature guide. Match the exact run, proof,
request, reasoned review and release. Retain the source, theorem, imports,
executables, command outputs and post-exit process-group observations. Require a
separate accepted claim correspondence with exact theorem hypotheses.

Run pstack statechart on `OrdinaryChecker.tla` with `ordinary-checker.cfg`,
`ordinary-checker-view.mjs` and `ordinary-checker-chart.mmd`. Each bypass must
violate its ordinary checker invariant. Restore the normal configuration.
The model abstracts the exact tuple, checker closure, correspondence and accepted
hypotheses. Use compiled negative controls to verify actual refusal.

The model covers one admitted or stale packet, one private or excluded parent, and
one optional child. It abstracts path and byte equality, worker settlement and
durability. Use compiled fault controls and actual observed files for those claims.
Independently accepted math and assessment evidence has a separate owner.
