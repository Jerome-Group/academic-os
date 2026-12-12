------------------- MODULE HistoricalPreferencesProjection -----------------
CONSTANT Bypass
VARIABLES observed, phase, authority

vars == <<observed, phase, authority>>

Init ==
  /\ observed \in [packet : BOOLEAN, installed : BOOLEAN, archive : BOOLEAN, pin : BOOLEAN,
                  overlay : BOOLEAN, closingRead : BOOLEAN]
  /\ phase = "packet"
  /\ authority = "none"

Check(before, after) ==
  /\ phase = before
  /\ phase' = IF observed[before] \/ before = Bypass THEN after ELSE "refused"
  /\ authority' = IF phase' = "projected" THEN "unadmitted" ELSE "none"
  /\ UNCHANGED observed

Next ==
  \/ Check("packet", "installed")
  \/ Check("installed", "archive")
  \/ Check("archive", "pin")
  \/ Check("pin", "overlay")
  \/ Check("overlay", "closingRead")
  \/ Check("closingRead", "projected")
  \/ /\ phase \in {"refused", "projected"}
     /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

BindsPacket == phase = "projected" => observed.packet
BindsArchive == phase = "projected" => observed.archive
BindsGoverningPin == phase = "projected" => observed.installed /\ observed.pin
RequiresOverlayAbsence == phase = "projected" => observed.overlay
ConfirmsReadback == phase = "projected" => observed.closingRead
GrantsNoAuthority == phase = "projected" => authority = "unadmitted"
=============================================================================
