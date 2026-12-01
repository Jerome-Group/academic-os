--------------------------- MODULE VerificationRun ---------------------------
CONSTANTS IgnoreAdmission, KeepChild
VARIABLES state, input, owner, child, claim
variables == <<state, input, owner, child, claim>>

Init == /\ state = "Requested"
        /\ input = "unknown" /\ owner = "unknown" /\ child = FALSE /\ claim = FALSE

Observe == /\ state = "Requested"
           /\ state' = "Observed"
           /\ input' \in {"accepted", "stale"}
           /\ owner' \in {"private", "excluded"}
           /\ UNCHANGED <<child, claim>>

Reserve == /\ state = "Observed"
           /\ claim' = ((input = "accepted" /\ owner = "private") \/ IgnoreAdmission)
           /\ state' = IF claim' THEN "Reserved" ELSE "Refused"
           /\ UNCHANGED <<input, owner, child>>

Drive == /\ state = "Reserved"
         /\ state' = "Running"
         /\ child' \in {TRUE, FALSE}
         /\ UNCHANGED <<input, owner, claim>>

Drain == /\ state = "Running"
         /\ state' = "Drained"
         /\ child' = (child /\ KeepChild)
         /\ UNCHANGED <<input, owner, claim>>

ReadProof == /\ state = "Drained"
             /\ state' = "ReadBack"
             /\ UNCHANGED <<input, owner, child, claim>>

Interrupt == /\ state \in {"Reserved", "Drained"}
             /\ state' \in {"InterruptionRecorded", "InterruptionUnconfirmed"}
             /\ UNCHANGED <<input, owner, child, claim>>

Done == state \in {"ReadBack", "Refused", "InterruptionRecorded", "InterruptionUnconfirmed"}
        /\ UNCHANGED variables
Next == Observe \/ Reserve \/ Drive \/ Drain \/ ReadProof \/ Interrupt \/ Done

ClaimRequiresAdmission == claim => input = "accepted" /\ owner = "private"
ReadBackRequiresDrain == state = "ReadBack" => ~child
InterruptionRequiresClaim == state \in {"InterruptionRecorded", "InterruptionUnconfirmed"} => claim
=============================================================================
