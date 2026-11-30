------------------------ MODULE DirectRecovery ------------------------
CONSTANT PermitMissingBackup
VARIABLES phase, captured, sent
vars == <<phase, captured, sent>>

Init == /\ phase = "pending"
        /\ captured = FALSE
        /\ sent = FALSE

Observe == /\ phase = "pending"
           /\ phase' = "observed"
           /\ UNCHANGED <<captured, sent>>

Capture == /\ phase = "observed"
           /\ phase' = "captured"
           /\ captured' = TRUE
           /\ UNCHANGED sent

Park == /\ phase \in {"pending", "observed", "captured"}
        /\ phase' = "parked"
        /\ UNCHANGED <<captured, sent>>

Send == /\ phase = "captured" \/ (PermitMissingBackup /\ phase = "observed")
        /\ phase' = "sent"
        /\ sent' = TRUE
        /\ UNCHANGED captured

Settle == /\ phase = "sent"
          /\ phase' = "settled"
          /\ UNCHANGED <<captured, sent>>

Done == /\ phase \in {"parked", "settled"}
        /\ UNCHANGED vars

Next == Observe \/ Capture \/ Park \/ Send \/ Settle \/ Done

SendRequiresBackup == sent => captured
ParkedNeverSent == phase = "parked" => ~sent
=============================================================================
