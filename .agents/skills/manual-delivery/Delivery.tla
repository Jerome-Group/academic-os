----------------------------- MODULE Delivery ------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, scope, permitted, remaining, active, sent, calls, proved, shown, stopped
vars == <<phase, scope, permitted, remaining, active, sent, calls, proved, shown, stopped>>
Enabled == {1, 2, 3}
Fresh == /\ active = 0 /\ sent = {} /\ remaining = {} /\ calls = 0
         /\ proved = FALSE /\ shown = FALSE /\ stopped = FALSE
Init == /\ phase = "View" /\ scope = {} /\ permitted = FALSE /\ Fresh

Choose == /\ phase = "View"
          /\ phase' = "Check"
          /\ scope' \in {{1,2}, {3}, Enabled}
          /\ permitted' \in BOOLEAN
          /\ UNCHANGED <<remaining,active,sent,calls,proved,shown,stopped>>

Accept == /\ phase = "Check" /\ (permitted \/ Fault = "admit")
          /\ phase' = "Queue"
          /\ remaining' = IF Fault = "extra" THEN scope \cup {4} ELSE scope
          /\ UNCHANGED <<scope,permitted,active,sent,calls,proved,shown,stopped>>

Reject == /\ phase = "Check" /\ ~permitted
          /\ phase' = "Refuse"
          /\ UNCHANGED <<scope,permitted,remaining,active,sent,calls,proved,shown,stopped>>

Dispatch == /\ phase = "Queue" /\ remaining # {}
            /\ phase' = "Pull"
            /\ active' = CHOOSE s \in remaining : \A t \in remaining : s <= t
            /\ remaining' = remaining \ {active'}
            /\ sent' = sent \cup {active'}
            /\ calls' = calls + (IF Fault = "repeat" THEN 2 ELSE 1)
            /\ proved' = FALSE /\ shown' = FALSE
            /\ UNCHANGED <<scope,permitted,stopped>>

Readback == /\ phase = "Pull"
            /\ phase' = "Result"
            /\ proved' \in BOOLEAN
            /\ shown' = (proved' \/ Fault = "trust")
            /\ active' = 0
            /\ UNCHANGED <<scope,permitted,remaining,calls,sent,stopped>>

Hold == /\ phase \in {"Pull","Queue"}
        /\ phase' = IF Fault = "resume" /\ remaining # {} THEN "Queue" ELSE "Held"
        /\ stopped' = TRUE /\ active' = 0
        /\ UNCHANGED <<scope,permitted,remaining,sent,calls,proved,shown>>

Advance == /\ phase = "Result"
           /\ phase' = IF remaining = {} \/ Fault = "omit" THEN "Done" ELSE "Queue"
           /\ UNCHANGED <<scope,permitted,remaining,active,sent,calls,proved,shown,stopped>>

Reopen == /\ phase \in {"Refuse","Done","Held"}
          /\ phase' = "View" /\ scope' = {} /\ permitted' = FALSE
          /\ active' = 0 /\ sent' = {} /\ remaining' = {} /\ calls' = 0
          /\ proved' = FALSE /\ shown' = FALSE /\ stopped' = FALSE

Next == Choose \/ Accept \/ Reject \/ Dispatch \/ Readback \/ Hold \/ Advance \/ Reopen
ExplicitRequest == phase \in {"Queue","Pull","Result","Done","Held"} => permitted
SelectedOnly == (sent \cup remaining) \subseteq scope /\ scope \subseteq Enabled
Sent(s) == IF s \in sent THEN 1 ELSE 0
OncePerSite == Sent(1) + Sent(2) + Sent(3) = calls
CurrentProof == shown => proved
StopBatch == stopped => phase = "Held"
AllSelected == phase = "Done" => sent = scope
=============================================================================
