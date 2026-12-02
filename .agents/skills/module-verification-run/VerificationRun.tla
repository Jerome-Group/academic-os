--------------------------- MODULE VerificationRun ---------------------------
CONSTANTS IgnoreAdmission, IgnoreScope, KeepChild
VARIABLES state, input, source, owner, child, claim
variables == <<state, input, source, owner, child, claim>>

Init == /\ state = "Requested"
        /\ input = "unknown" /\ source = "unknown" /\ owner = "unknown" /\ child = FALSE /\ claim = FALSE

Observe == /\ state = "Requested"
           /\ state' = "Observed"
           /\ input' \in {"accepted", "stale"}
           /\ source' \in {"synthetic", "acquired"}
           /\ owner' \in {"private", "excluded", "wrong-scope"}
           /\ UNCHANGED <<child, claim>>

Reserve == /\ state = "Observed"
           /\ claim' = ((input = "accepted" /\
                          (owner = "private" \/ (owner = "wrong-scope" /\ IgnoreScope)))
                         \/ IgnoreAdmission)
           /\ state' = IF claim' THEN "Reserved" ELSE "Refused"
           /\ UNCHANGED <<input, source, owner, child>>

Drive == /\ state = "Reserved"
         /\ state' = "Running"
         /\ child' \in IF source = "acquired" THEN {FALSE} ELSE {TRUE, FALSE}
         /\ UNCHANGED <<input, source, owner, claim>>

Drain == /\ state = "Running"
         /\ state' = "Drained"
         /\ child' = (child /\ KeepChild)
         /\ UNCHANGED <<input, source, owner, claim>>

ReadProof == /\ state = "Drained"
             /\ state' = "ReadBack"
             /\ UNCHANGED <<input, source, owner, child, claim>>

Interrupt == /\ state \in {"Reserved", "Drained"}
             /\ state' \in {"InterruptionRecorded", "InterruptionUnconfirmed"}
             /\ UNCHANGED <<input, source, owner, child, claim>>

Done == state \in {"ReadBack", "Refused", "InterruptionRecorded", "InterruptionUnconfirmed"}
        /\ UNCHANGED variables
Next == Observe \/ Reserve \/ Drive \/ Drain \/ ReadProof \/ Interrupt \/ Done

ClaimRequiresAdmission == claim => input = "accepted" /\ owner # "excluded"
ClaimRequiresMatchingOwner == claim => owner = "private"
AcquiredRunRequiresNoToolChild == source = "acquired" => ~child
ReadBackRequiresDrain == state = "ReadBack" => ~child
InterruptionRequiresClaim == state \in {"InterruptionRecorded", "InterruptionUnconfirmed"} => claim
=============================================================================
