---------------------------- MODULE StructuralKit ----------------------------
CONSTANTS PermitCallerFixture, PermitStaleAcquisition, PermitUnsettledPublication, IgnoreKitChange, IgnoreDriveAuthority
VARIABLES phase, entry, fixture, acquired, authority, release, kit, runKit, driveAuthority
vars == <<phase, entry, fixture, acquired, authority, release, kit, runKit, driveAuthority>>

Init == /\ phase = "Requested"
        /\ entry = "unchecked"
        /\ fixture = "unchecked"
        /\ acquired = "unchecked"
        /\ authority = "unchecked"
        /\ release = "unchecked"
        /\ kit = "unread"
        /\ runKit = "unchecked"
        /\ driveAuthority = "unchecked"

ObserveInputs == /\ phase = "Requested"
                 /\ phase' = "Observed"
                 /\ entry' \in {"synthetic", "acquired", "publication"}
                 /\ IF entry' = "synthetic"
                       THEN /\ fixture' \in {"installed", "caller-only"}
                            /\ acquired' = "unused"
                       ELSE /\ fixture' = "unused"
                            /\ acquired' \in IF entry' = "acquired"
                                 THEN {"matched", "unowned", "changed-receipt",
                                       "changed-manifest", "changed-member", "unsupported-scope"}
                                 ELSE {"settled-current", "unsettled", "changed-receipt",
                                       "changed-manifest", "changed-placement"}
                 /\ authority' \in {"generated", "mixed"}
                 /\ release' \in {"matching", "changed"}
                 /\ UNCHANGED <<kit, runKit, driveAuthority>>

Compile == /\ phase = "Observed"
           /\ phase' = IF (IF entry = "synthetic"
                                THEN fixture = "installed" \/ PermitCallerFixture
                                ELSE IF entry = "acquired"
                                     THEN acquired = "matched" \/ PermitStaleAcquisition
                                     ELSE acquired = "settled-current" \/ PermitUnsettledPublication)
                            /\ authority = "generated" /\ release = "matching"
                       THEN "Compiled" ELSE "Refused"
           /\ UNCHANGED <<entry, fixture, acquired, authority, release, kit, runKit, driveAuthority>>

ObserveKit == /\ phase = "Compiled"
              /\ phase' = "KitRead"
              /\ kit' \in {"matching", "changed"}
              /\ UNCHANGED <<entry, fixture, acquired, authority, release, runKit, driveAuthority>>

InspectKit == /\ phase = "KitRead"
              /\ phase' = IF kit = "matching" \/ IgnoreKitChange THEN "Healthy"
                           ELSE "Refused"
              /\ UNCHANGED <<entry, fixture, acquired, authority, release, kit, runKit, driveAuthority>>

ObserveDrive == /\ phase = "Healthy"
                /\ phase' = "DriveObserved"
                /\ runKit' \in {"matching", "changed"}
                /\ driveAuthority' \in IF entry = "synthetic"
                                           THEN {"installed", "unavailable"} ELSE {"unavailable"}
                /\ UNCHANGED <<entry, fixture, acquired, authority, release, kit>>

Drive == /\ phase = "DriveObserved"
         /\ phase' = IF entry = "synthetic"
                         /\ (driveAuthority = "installed" \/ IgnoreDriveAuthority)
                         /\ runKit = "matching"
                     THEN "Executed" ELSE "Refused"
         /\ UNCHANGED <<entry, fixture, acquired, authority, release, kit, runKit, driveAuthority>>

Done == phase \in {"Healthy", "Refused", "Executed"} /\ UNCHANGED vars
Next == ObserveInputs \/ Compile \/ ObserveKit \/ InspectKit \/ ObserveDrive \/ Drive \/ Done

HasKit == phase \in {"Compiled", "KitRead", "Healthy", "DriveObserved", "Executed"}
KitRequiresInstalledFixture ==
  HasKit /\ entry = "synthetic" =>
    fixture = "installed" /\ authority = "generated" /\ release = "matching"
KitRequiresExactAcquisition ==
  HasKit /\ entry = "acquired" =>
    acquired = "matched" /\ authority = "generated" /\ release = "matching"
PublicationKitRequiresSettledSelection ==
  HasKit /\ entry = "publication" =>
    acquired = "settled-current" /\ authority = "generated" /\ release = "matching"
HealthyRequiresMatchingKit ==
  phase \in {"Healthy", "DriveObserved", "Executed"} => kit = "matching"
DriveRequiresInstalledAuthority ==
  phase = "Executed" => entry = "synthetic" /\ driveAuthority = "installed" /\ runKit = "matching"
=============================================================================
