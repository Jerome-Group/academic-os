----------------------------- MODULE Delivery ------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, scope, request, remaining, active, sent, calls, proved, shown, stopped
vars == <<phase, scope, request, remaining, active, sent, calls, proved, shown, stopped>>
Enabled == {1, 2, 3}
Origins == {"Direct", "HTTPS"}
Empty == [approved |-> FALSE, issued |-> "None", posted |-> "None"]
SameOrigin == request.issued = request.posted
Started == phase \in {"Queue","Pull","Result","Done","Held","Login"}
Fresh == /\ active = 0 /\ sent = {} /\ remaining = {} /\ calls = 0
         /\ proved = FALSE /\ shown = FALSE /\ stopped = FALSE
Init == /\ phase = "View" /\ scope = {} /\ request = Empty /\ Fresh

Choose == /\ phase = "View"
          /\ phase' = "Check"
          /\ scope' \in {{1,2}, {3}, Enabled, {}}
          /\ request' \in [approved: BOOLEAN, issued: Origins, posted: Origins \cup {"Invalid"}]
          /\ UNCHANGED <<remaining,active,sent,calls,proved,shown,stopped>>

Login == /\ phase = "Check" /\ scope = {} /\ request.issued = "HTTPS"
         /\ request.approved /\ SameOrigin /\ phase' = "Login"
         /\ UNCHANGED <<scope,request,remaining,active,sent,calls,proved,shown,stopped>>

Accept == /\ phase = "Check" /\ scope # {}
          /\ (request.approved \/ Fault = "admit")
          /\ (SameOrigin \/ Fault = "origin")
          /\ phase' = "Queue"
          /\ remaining' = IF Fault = "extra" THEN scope \cup {4} ELSE scope
          /\ UNCHANGED <<scope,request,active,sent,calls,proved,shown,stopped>>

Reject == /\ phase = "Check" /\ ~(request.approved /\ SameOrigin /\ (scope # {} \/ request.issued = "HTTPS"))
          /\ phase' = "Refuse"
          /\ UNCHANGED <<scope,request,remaining,active,sent,calls,proved,shown,stopped>>

Dispatch == /\ phase = "Queue" /\ remaining # {}
            /\ phase' = "Pull"
            /\ active' = CHOOSE s \in remaining : \A t \in remaining : s <= t
            /\ remaining' = remaining \ {active'}
            /\ sent' = sent \cup {active'}
            /\ calls' = calls + (IF Fault = "repeat" THEN 2 ELSE 1)
            /\ proved' = FALSE /\ shown' = FALSE
            /\ UNCHANGED <<scope,request,stopped>>

Readback == /\ phase = "Pull"
            /\ phase' = "Result"
            /\ proved' \in BOOLEAN
            /\ shown' = (proved' \/ Fault = "trust")
            /\ active' = 0
            /\ UNCHANGED <<scope,request,remaining,calls,sent,stopped>>

Hold == /\ phase \in {"Pull","Queue"}
        /\ phase' = IF Fault = "resume" /\ remaining # {} THEN "Queue" ELSE "Held"
        /\ stopped' = TRUE /\ active' = 0
        /\ UNCHANGED <<scope,request,remaining,sent,calls,proved,shown>>

Advance == /\ phase = "Result"
           /\ phase' = IF remaining = {} \/ Fault = "omit" THEN "Done" ELSE "Queue"
           /\ UNCHANGED <<scope,request,remaining,active,sent,calls,proved,shown,stopped>>

Reopen == /\ phase \in {"Refuse","Done","Held","Login"}
          /\ phase' = "View" /\ scope' = {} /\ request' = Empty
          /\ active' = 0 /\ sent' = {} /\ remaining' = {} /\ calls' = 0
          /\ proved' = FALSE /\ shown' = FALSE /\ stopped' = FALSE

Next == Choose \/ Login \/ Accept \/ Reject \/ Dispatch \/ Readback \/ Hold \/ Advance \/ Reopen
ExplicitRequest == Started => request.approved
OriginBound == Started => SameOrigin /\ (phase = "Login" => request.issued = "HTTPS" /\ Fresh)
SelectedOnly == (sent \cup remaining) \subseteq scope /\ scope \subseteq Enabled
Sent(s) == IF s \in sent THEN 1 ELSE 0
OncePerSite == Sent(1) + Sent(2) + Sent(3) = calls
CurrentProof == shown => proved
StopBatch == stopped => phase = "Held"
AllSelected == phase = "Done" => sent = scope
=============================================================================
