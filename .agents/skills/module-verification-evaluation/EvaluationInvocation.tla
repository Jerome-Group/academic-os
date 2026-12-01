----------------------- MODULE EvaluationInvocation -----------------------
CONSTANTS UseCompletedDigest, IgnoreContextIdentity, IgnoreReceiptClosure
VARIABLES phase, identity, receipt
vars == <<phase, identity, receipt>>

Init == /\ phase = "Frozen"
        /\ identity = "unknown"
        /\ receipt = "unknown"

Prepare == /\ phase = "Frozen"
           /\ phase' = "Prepared"
           /\ UNCHANGED <<identity, receipt>>

RecordReads == /\ phase = "Prepared"
               /\ ~UseCompletedDigest
               /\ phase' = "ReadsBound"
               /\ UNCHANGED <<identity, receipt>>

RecordContext == /\ phase = "ReadsBound"
                 /\ phase' = "ContextBound"
                 /\ identity' \in {"matching", "substituted"}
                 /\ UNCHANGED receipt

SealCompletion == /\ phase = "ContextBound"
                  /\ phase' = "Completed"
                  /\ UNCHANGED <<identity, receipt>>

CheckIdentity == /\ phase = "Completed"
                 /\ phase' = IF identity = "matching" \/ IgnoreContextIdentity
                             THEN "IdentityVerified" ELSE "Refused"
                 /\ UNCHANGED <<identity, receipt>>

CheckReceipt == /\ phase = "IdentityVerified"
                /\ receipt' \in {"complete", "incomplete"}
                /\ phase' = IF receipt' = "complete" \/ IgnoreReceiptClosure
                            THEN "Verified" ELSE "Refused"
                /\ UNCHANGED identity

Done == phase \in {"Verified", "Refused"} /\ UNCHANGED vars
Next == Prepare \/ RecordReads \/ RecordContext \/ SealCompletion \/ CheckIdentity \/ CheckReceipt \/ Done

VerifiedContextMatchesLaunch == phase # "Verified" \/ identity = "matching"
VerifiedReceiptHasExactClosure == phase # "Verified" \/ receipt = "complete"
=============================================================================
