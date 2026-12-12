-------------------------- MODULE ArtifactPlan -----------------------------
CONSTANT Bypass
VARIABLES observed, phase, authority, controlDestination

vars == <<observed, phase, authority, controlDestination>>

Init ==
  /\ observed \in [source : BOOLEAN, destination : BOOLEAN, tree : BOOLEAN, retention : BOOLEAN,
                  classification : BOOLEAN, naming : BOOLEAN]
  /\ phase = "source"
  /\ authority = "none"
  /\ controlDestination = "none"

Check(before, after) ==
  /\ phase = before
  /\ phase' = IF observed[before] \/ Bypass = before THEN after ELSE "refused"
  /\ authority' =
       IF phase' = "compiled"
       THEN IF Bypass = "authority" THEN "admitted" ELSE "unadmitted"
       ELSE "none"
  /\ controlDestination' =
       IF phase' = "compiled"
       THEN IF Bypass = "archive" THEN "module" ELSE "archive"
       ELSE "none"
  /\ UNCHANGED observed

Next ==
  \/ Check("source", "destination")
  \/ Check("destination", "tree")
  \/ Check("tree", "retention")
  \/ Check("retention", "classification")
  \/ Check("classification", "naming")
  \/ Check("naming", "compiled")
  \/ /\ phase \in {"compiled", "refused"}
     /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

BindsSource == phase = "compiled" => observed.source
BindsDestination == phase = "compiled" => observed.destination
CoversRetention == phase = "compiled" => observed.retention
CoversMembers == phase = "compiled" => observed.tree /\ observed.classification
ResolvesNames == phase = "compiled" => observed.naming
GrantsNoAuthority == phase = "compiled" => authority = "unadmitted"
ArchivesControls == phase = "compiled" => controlDestination = "archive"
=============================================================================
