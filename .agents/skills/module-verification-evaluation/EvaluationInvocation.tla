----------------------- MODULE EvaluationInvocation -----------------------
CONSTANTS UseCompletedDigest, IgnoreContextIdentity, IgnoreReceiptClosure, IgnoreCheckerEvidence
VARIABLES phase, identity, receipt, checkers
vars == <<phase, identity, receipt, checkers>>

Init == /\ phase = "Frozen"
        /\ identity = "unknown"
        /\ receipt = "unknown"
        /\ checkers = "unknown"

Prepare == /\ phase = "Frozen"
           /\ phase' = "Prepared"
           /\ UNCHANGED <<identity, receipt, checkers>>

RecordReads == /\ phase = "Prepared"
               /\ ~UseCompletedDigest
               /\ phase' = "ReadsBound"
               /\ UNCHANGED <<identity, receipt, checkers>>

RecordContext == /\ phase = "ReadsBound"
                 /\ phase' = "ContextBound"
                 /\ identity' \in {"matching", "substituted"}
                 /\ UNCHANGED <<receipt, checkers>>

SealCompletion == /\ phase = "ContextBound"
                  /\ phase' = "Completed"
                  /\ UNCHANGED <<identity, receipt, checkers>>

CheckIdentity == /\ phase = "Completed"
                 /\ phase' = IF identity = "matching" \/ IgnoreContextIdentity
                             THEN "IdentityVerified" ELSE "Refused"
                 /\ UNCHANGED <<identity, receipt, checkers>>

CheckReceipt == /\ phase = "IdentityVerified"
                /\ receipt' \in {"complete", "incomplete"}
                /\ phase' = IF receipt' = "complete" \/ IgnoreReceiptClosure
                            THEN "ReceiptVerified" ELSE "Refused"
                /\ UNCHANGED <<identity, checkers>>

CheckFixedCases == /\ phase = "ReceiptVerified"
                   /\ checkers' \in {"bound", "outcome-only"}
                   /\ phase' = IF checkers' = "bound" \/ IgnoreCheckerEvidence
                               THEN "Verified" ELSE "Refused"
                   /\ UNCHANGED <<identity, receipt>>

Done == phase \in {"Verified", "Refused"} /\ UNCHANGED vars
Next == Prepare \/ RecordReads \/ RecordContext \/ SealCompletion \/ CheckIdentity \/ CheckReceipt \/ CheckFixedCases \/ Done

VerifiedContextMatchesLaunch == phase # "Verified" \/ identity = "matching"
VerifiedReceiptHasExactClosure == phase # "Verified" \/ receipt = "complete"
VerifiedCheckerEvidenceMatchesFreeze == phase # "Verified" \/ checkers = "bound"
=============================================================================
