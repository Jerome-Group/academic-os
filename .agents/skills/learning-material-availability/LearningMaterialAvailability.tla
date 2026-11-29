------------------------ MODULE LearningMaterialAvailability ------------------------
CONSTANT IgnorePartialInventory
VARIABLES phase, sourceValid, complete, entry, availability
vars == <<phase, sourceValid, complete, entry, availability>>

Init == /\ phase = "Awaiting"
        /\ sourceValid = FALSE /\ complete = FALSE
        /\ entry = "unknown" /\ availability = "unknown"

Observe == /\ phase = "Awaiting" /\ phase' = "Observed"
           /\ sourceValid' \in BOOLEAN /\ complete' \in BOOLEAN
           /\ entry' \in {"file", "other", "absent"}
           /\ UNCHANGED availability

Report == /\ phase = "Observed" /\ phase' = "Reported"
          /\ availability' = IF ~sourceValid THEN "invalid"
                              ELSE IF entry = "file" THEN "available"
                              ELSE IF entry = "other" THEN "not-file"
                              ELSE IF complete \/ IgnorePartialInventory THEN "missing"
                              ELSE "unavailable"
          /\ UNCHANGED <<sourceValid, complete, entry>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == Observe \/ Report \/ Done

MissingRequiresCompleteInventory == availability # "missing" \/ (complete /\ entry = "absent")
AvailableRequiresOrdinaryFile == availability # "available" \/ entry = "file"
InvalidMapCannotCertifyReference == phase # "Reported" \/ sourceValid \/ availability = "invalid"
=============================================================================
