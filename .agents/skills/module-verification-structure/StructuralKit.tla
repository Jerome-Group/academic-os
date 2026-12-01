---------------------------- MODULE StructuralKit ----------------------------
CONSTANTS PermitCallerFixture, IgnoreKitChange, IgnoreDriveAuthority
VARIABLES phase, fixture, authority, release, kit, runKit, driveAuthority
vars == <<phase, fixture, authority, release, kit, runKit, driveAuthority>>

Init == /\ phase = "Requested"
        /\ fixture = "unchecked"
        /\ authority = "unchecked"
        /\ release = "unchecked"
        /\ kit = "unread"
        /\ runKit = "unchecked"
        /\ driveAuthority = "unchecked"

ObserveInputs == /\ phase = "Requested"
                 /\ phase' = "Observed"
                 /\ fixture' \in {"installed", "caller-only"}
                 /\ authority' \in {"generated", "mixed"}
                 /\ release' \in {"matching", "changed"}
                 /\ UNCHANGED <<kit, runKit, driveAuthority>>

Compile == /\ phase = "Observed"
           /\ phase' = IF (fixture = "installed" \/ PermitCallerFixture)
                            /\ authority = "generated" /\ release = "matching"
                       THEN "Compiled" ELSE "Refused"
           /\ UNCHANGED <<fixture, authority, release, kit, runKit, driveAuthority>>

ObserveKit == /\ phase = "Compiled"
              /\ phase' = "KitRead"
              /\ kit' \in {"matching", "changed"}
              /\ UNCHANGED <<fixture, authority, release, runKit, driveAuthority>>

InspectKit == /\ phase = "KitRead"
              /\ phase' = IF kit = "matching" \/ IgnoreKitChange THEN "Healthy"
                           ELSE "Refused"
              /\ UNCHANGED <<fixture, authority, release, kit, runKit, driveAuthority>>

ObserveDrive == /\ phase = "Healthy"
                /\ phase' = "DriveObserved"
                /\ runKit' \in {"matching", "changed"}
                /\ driveAuthority' \in {"installed", "unavailable"}
                /\ UNCHANGED <<fixture, authority, release, kit>>

Drive == /\ phase = "DriveObserved"
         /\ phase' = IF (driveAuthority = "installed" \/ IgnoreDriveAuthority)
                         /\ runKit = "matching"
                     THEN "Executed" ELSE "Refused"
         /\ UNCHANGED <<fixture, authority, release, kit, runKit, driveAuthority>>

Done == phase \in {"Healthy", "Refused", "Executed"} /\ UNCHANGED vars
Next == ObserveInputs \/ Compile \/ ObserveKit \/ InspectKit \/ ObserveDrive \/ Drive \/ Done

KitRequiresInstalledFixture ==
  phase \in {"Compiled", "KitRead", "Healthy", "DriveObserved", "Executed"} =>
    fixture = "installed" /\ authority = "generated" /\ release = "matching"
HealthyRequiresMatchingKit ==
  phase \in {"Healthy", "DriveObserved", "Executed"} => kit = "matching"
DriveRequiresInstalledAuthority ==
  phase = "Executed" => driveAuthority = "installed" /\ runKit = "matching"
=============================================================================
