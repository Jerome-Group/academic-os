---------------------------- MODULE ReviewContexts ----------------------------
CONSTANTS BypassOwner, BypassTuple, BypassRun
VARIABLES owner, tuple, run, phase

vars == <<owner, tuple, run, phase>>

Init ==
  /\ owner \in {"fixed", "caller"}
  /\ tuple \in {"exact", "different"}
  /\ run \in {"original", "different"}
  /\ phase = "inspect"

Report ==
  /\ phase = "inspect"
  /\ phase' =
    IF /\ (BypassOwner \/ owner = "fixed")
       /\ (BypassTuple \/ tuple = "exact")
       /\ (BypassRun \/ run = "original")
    THEN "verified"
    ELSE "unmet"
  /\ UNCHANGED <<owner, tuple, run>>

Done == /\ phase # "inspect"
        /\ UNCHANGED vars

Next == Report \/ Done
Spec == Init /\ [][Next]_vars

VerifiedFixedOwner == phase = "verified" => owner = "fixed"
VerifiedExactTuple == phase = "verified" => tuple = "exact"
VerifiedOriginalRun == phase = "verified" => run = "original"
=============================================================================
