---
name: module-verification-run
description: Verify exact synthetic run admission, private owner allocation, bounded child settlement and proof readback.
---

# Owned synthetic verification run

Follow [the Module verification feature](../verify/features/module-verification.md).
Use a fixed synthetic runtime and an exclusive evidence parent on verified external
storage. Check the actual CLI and loopback Operations responses. Compare the run
root and evidence files with the returned proof. Review process identities after
the child and parent close. Stale or untrusted input refuses before reservation.

Run pstack statechart on `VerificationRun.tla` with `normal.cfg` and `view.mjs`.
Require the admission, worker settlement and interruption invariants to pass
with deadlock checking. Compare `chart.mmd`.
The admission bypass must violate `ClaimRequiresAdmission`. Keeping a child live
must violate `ReadBackRequiresDrain`. Restore the normal configuration and rerun.

`admitVerificationRun` binds the exact recompilation before `VerificationRunOwner`
reserves a claim. The owner rejects protected roots. The process observer signals
the worker group and waits for direct-child closure before scratch removal. Check
group absence independently after each response. The run reads back retained
evidence and the teardown record before reporting success.

An error after reservation returns the claim digest and the interruption receipt
binding if the owner can write and read it back. Verify a null receipt against the
private owner before retries. Parent termination can interrupt receipt recording.
Check incomplete owner directories after a reservation failure before a claim
could be read back.

The model covers one admitted or stale packet, one private or excluded parent, and
one optional child. It abstracts path and byte equality, worker settlement and
durability. Use compiled fault controls and actual observed files for those claims.
Independently accepted math and assessment evidence has a separate owner.
