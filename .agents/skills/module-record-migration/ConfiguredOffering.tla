-------------------------- MODULE ConfiguredOffering --------------------------
CONSTANT IgnoreOffering
VARIABLES phase, route, termsAgree
vars == <<phase, route, termsAgree>>

Init == /\ phase = "Awaiting"
        /\ route = "Tasks"
        /\ termsAgree = FALSE

Observe == /\ phase = "Awaiting"
           /\ phase' = "Observed"
           /\ route' \in {"Tasks", "Stage", "Apply"}
           /\ termsAgree' \in BOOLEAN

Decide == /\ phase = "Observed"
          /\ phase' = IF termsAgree \/ IgnoreOffering THEN "Admitted" ELSE "Refused"
          /\ UNCHANGED <<route, termsAgree>>

Done == phase \in {"Admitted", "Refused"} /\ UNCHANGED vars
Next == Observe \/ Decide \/ Done

AdmissionNeedsConfiguredTerm == phase # "Admitted" \/ termsAgree
=============================================================================
