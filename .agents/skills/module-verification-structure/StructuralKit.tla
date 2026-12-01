---------------------------- MODULE StructuralKit ----------------------------
CONSTANTS PermitCallerFixture, IgnoreKitChange
VARIABLES phase, fixture, authority, release, kit
vars == <<phase, fixture, authority, release, kit>>

Init == /\ phase = "Requested"
        /\ fixture = "unchecked"
        /\ authority = "unchecked"
        /\ release = "unchecked"
        /\ kit = "unread"

ObserveInputs == /\ phase = "Requested"
                 /\ phase' = "Observed"
                 /\ fixture' \in {"installed", "caller-only"}
                 /\ authority' \in {"generated", "mixed"}
                 /\ release' \in {"matching", "changed"}
                 /\ UNCHANGED kit

Compile == /\ phase = "Observed"
           /\ phase' = IF (fixture = "installed" \/ PermitCallerFixture)
                            /\ authority = "generated" /\ release = "matching"
                       THEN "Compiled" ELSE "Refused"
           /\ UNCHANGED <<fixture, authority, release, kit>>

ObserveKit == /\ phase = "Compiled"
              /\ phase' = "KitRead"
              /\ kit' \in {"matching", "changed"}
              /\ UNCHANGED <<fixture, authority, release>>

InspectKit == /\ phase = "KitRead"
              /\ phase' = IF kit = "matching" \/ IgnoreKitChange THEN "Healthy"
                           ELSE "Refused"
              /\ UNCHANGED <<fixture, authority, release, kit>>

Done == phase \in {"Healthy", "Refused"} /\ UNCHANGED vars
Next == ObserveInputs \/ Compile \/ ObserveKit \/ InspectKit \/ Done

KitRequiresInstalledFixture ==
  phase \in {"Compiled", "KitRead", "Healthy"} =>
    fixture = "installed" /\ authority = "generated" /\ release = "matching"
HealthyRequiresMatchingKit == phase = "Healthy" => kit = "matching"
=============================================================================
