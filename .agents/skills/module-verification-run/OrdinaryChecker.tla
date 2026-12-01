---------------------------- MODULE OrdinaryChecker ----------------------------
CONSTANTS BypassTarget, BypassChecker, BypassCorrespondence, BypassAssumptions
VARIABLES target, checker, correspondence, assumptions, phase

vars == <<target, checker, correspondence, assumptions, phase>>

Init ==
  /\ target \in {"exact", "different"}
  /\ checker \in {"complete", "missing"}
  /\ correspondence \in {"accepted-separate", "missing"}
  /\ assumptions \in {"accepted", "unbound"}
  /\ phase = "inspect"

Report ==
  /\ phase = "inspect"
  /\ phase' =
    IF /\ (BypassTarget \/ target = "exact")
       /\ (BypassChecker \/ checker = "complete")
       /\ (BypassCorrespondence \/ correspondence = "accepted-separate")
       /\ (BypassAssumptions \/ assumptions = "accepted")
    THEN "satisfied"
    ELSE "unmet"
  /\ UNCHANGED <<target, checker, correspondence, assumptions>>

Done == /\ phase # "inspect"
        /\ UNCHANGED vars

Next == Report \/ Done
Spec == Init /\ [][Next]_vars

UsesExactTarget == phase = "satisfied" => target = "exact"
UsesCheckerClosure == phase = "satisfied" => checker = "complete"
UsesSeparateCorrespondence == phase = "satisfied" => correspondence = "accepted-separate"
UsesAcceptedAssumptions == phase = "satisfied" => assumptions = "accepted"
CompleteSatisfies ==
  (phase # "inspect" /\ target = "exact" /\ checker = "complete" /\
    correspondence = "accepted-separate" /\ assumptions = "accepted") => phase = "satisfied"
=============================================================================
