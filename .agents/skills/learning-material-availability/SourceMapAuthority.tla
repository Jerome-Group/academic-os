---- MODULE SourceMapAuthority ----
CONSTANT IgnoreSelected
VARIABLES phase, authority, selected, route
vars == <<phase, authority, selected, route>>
Init == /\ phase = "Awaiting" /\ authority = "unknown" /\ selected = "unknown" /\ route = "unknown"
Observe == /\ phase = "Awaiting" /\ phase' = "Observed"
           /\ authority' \in {"legacy", "selected", "native"}
           /\ selected' \in {"present", "absent", "invalid"}
           /\ UNCHANGED route
Report == /\ phase = "Observed" /\ phase' = "Reported"
          /\ route' = IF authority = "native" THEN "refused"
                       ELSE IF authority = "legacy" THEN "legacy"
                       ELSE IF selected = "invalid" THEN "refused"
                       ELSE IF IgnoreSelected THEN "legacy"
                       ELSE IF selected = "absent" THEN "selected-absent" ELSE "selected"
          /\ UNCHANGED <<authority, selected>>
Done == phase = "Reported" /\ UNCHANGED vars
Next == Observe \/ Report \/ Done
SelectedNeverFallsBack == authority # "selected" \/ route # "legacy"
NativeCannotCertifyMaterials == phase # "Reported" \/ authority # "native" \/ route = "refused"
AbsentSelectionStaysAbsent == phase # "Reported" \/ authority # "selected" \/ selected # "absent" \/ route = "selected-absent"
====
