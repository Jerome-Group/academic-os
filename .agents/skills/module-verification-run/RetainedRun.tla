------------------------------- MODULE RetainedRun -------------------------------
CONSTANTS BypassOwner, BypassEvidence, BypassSettlement
VARIABLES owner, evidence, settlement, phase

vars == <<owner, evidence, settlement, phase>>

Init ==
  /\ owner \in {"fixed", "foreign"}
  /\ evidence \in {"exact", "changed", "escaped"}
  /\ settlement \in {"settled", "interruption", "scratch"}
  /\ phase = "inspect"

Report ==
  /\ phase = "inspect"
  /\ phase' =
      IF /\ (BypassOwner \/ owner = "fixed")
         /\ (BypassEvidence \/ evidence = "exact")
         /\ (BypassSettlement \/ settlement = "settled")
      THEN "verified"
      ELSE "refused"
  /\ UNCHANGED <<owner, evidence, settlement>>

Done == /\ phase # "inspect"
        /\ UNCHANGED vars

Next == Report \/ Done
Spec == Init /\ [][Next]_vars

VerifiedOwned == phase = "verified" => owner = "fixed"
VerifiedExact == phase = "verified" => evidence = "exact"
VerifiedSettled == phase = "verified" => settlement = "settled"
=============================================================================
