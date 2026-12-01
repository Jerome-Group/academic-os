-------------------------- MODULE ArtifactPlan -----------------------------
CONSTANT Bypass
VARIABLES observed, phase, authority

vars == <<observed, phase, authority>>

Init ==
  /\ observed \in [source : BOOLEAN, destination : BOOLEAN,
                  classification : BOOLEAN, naming : BOOLEAN]
  /\ phase = "source"
  /\ authority = "none"

Check(before, after) ==
  /\ phase = before
  /\ phase' = IF observed[before] \/ Bypass = before THEN after ELSE "refused"
  /\ authority' =
       IF phase' = "compiled"
       THEN IF Bypass = "authority" THEN "admitted" ELSE "unadmitted"
       ELSE "none"
  /\ UNCHANGED observed

Next ==
  \/ Check("source", "destination")
  \/ Check("destination", "classification")
  \/ Check("classification", "naming")
  \/ Check("naming", "compiled")
  \/ /\ phase \in {"compiled", "refused"}
     /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

BindsSource == phase = "compiled" => observed.source
BindsDestination == phase = "compiled" => observed.destination
CoversMembers == phase = "compiled" => observed.classification
ResolvesNames == phase = "compiled" => observed.naming
GrantsNoAuthority == phase = "compiled" => authority = "unadmitted"
=============================================================================
