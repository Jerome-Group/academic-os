-------------------- MODULE HistoricalControllerProjection ------------------
CONSTANT Bypass
VARIABLES observed, phase, authority

vars == <<observed, phase, authority>>

Init ==
  /\ observed \in [packet : BOOLEAN, release : BOOLEAN, custody : BOOLEAN,
                  controls : BOOLEAN, closingRead : BOOLEAN]
  /\ phase = "packet"
  /\ authority = "none"

Check(before, after) ==
  /\ phase = before
  /\ phase' = IF observed[before] \/ before = Bypass THEN after ELSE "refused"
  /\ authority' = IF phase' = "projected" THEN "unadmitted" ELSE "none"
  /\ UNCHANGED observed

Next ==
  \/ Check("packet", "release")
  \/ Check("release", "custody")
  \/ Check("custody", "controls")
  \/ Check("controls", "closingRead")
  \/ Check("closingRead", "projected")
  \/ /\ phase \in {"refused", "projected"}
     /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

BindsPacket == phase = "projected" => observed.packet
BindsRelease == phase = "projected" => observed.release
RequiresCustody == phase = "projected" => observed.custody
ProjectsValidatedControls == phase = "projected" => observed.controls
RechecksPacket == phase = "projected" => observed.closingRead
GrantsNoAuthority == phase = "projected" => authority = "unadmitted"
=============================================================================
