-------------------------- MODULE ContextTransitionCheck ---------------------
CONSTANT Bypass
VARIABLES observed, phase, authority

vars == <<observed, phase, authority>>

Init ==
  /\ observed \in [proposal : BOOLEAN, graph : BOOLEAN, records : BOOLEAN,
                  archives : BOOLEAN, readback : BOOLEAN]
  /\ phase = "proposal"
  /\ authority = "none"

Check(before, after) ==
  /\ phase = before
  /\ phase' = IF observed[before] \/ Bypass = before THEN after ELSE "refused"
  /\ authority' =
       IF phase' = "checked"
       THEN IF Bypass = "authority" THEN "admitted" ELSE "unadmitted"
       ELSE "none"
  /\ UNCHANGED observed

Done ==
  /\ phase \in {"checked", "refused"}
  /\ UNCHANGED vars

Next ==
  \/ Check("proposal", "graph")
  \/ Check("graph", "records")
  \/ Check("records", "archives")
  \/ Check("archives", "readback")
  \/ Check("readback", "checked")
  \/ Done

Spec == Init /\ [][Next]_vars

CheckRequiresCurrentProposal == phase = "checked" => observed.proposal
CheckRequiresBoundGraph == phase = "checked" => observed.graph
CheckRequiresExactRecords == phase = "checked" => observed.records
CheckRequiresExactArchives == phase = "checked" => observed.archives
CheckRequiresCurrentReadback == phase = "checked" => observed.readback
CheckIsUnadmitted == phase = "checked" => authority = "unadmitted"
=============================================================================
