----------------------------- MODULE RecordActivation -----------------------------
CONSTANT IgnoreSourceFence, SelectBeforeRetention
VARIABLES phase, current, privatePlan, retained, selected, interrupted
vars == <<phase, current, privatePlan, retained, selected, interrupted>>
Init == /\ phase = "Legacy" /\ current = TRUE /\ privatePlan = FALSE
        /\ retained = FALSE /\ selected = FALSE /\ interrupted = FALSE
Stage == /\ phase = "Legacy" /\ phase' = "Staging"
         /\ UNCHANGED <<current, privatePlan, retained, selected, interrupted>>
KeepPlan == /\ phase = "Staging" /\ current /\ phase' = "Staged" /\ privatePlan' = TRUE
            /\ UNCHANGED <<current, retained, selected, interrupted>>
Change == /\ phase \in {"Staging", "Staged", "Applying", "Retained"} /\ current
          /\ current' = FALSE /\ UNCHANGED <<phase, privatePlan, retained, selected, interrupted>>
Apply == /\ phase = "Staged" /\ (current \/ IgnoreSourceFence)
         /\ phase' = "Applying" /\ UNCHANGED <<current, privatePlan, retained, selected, interrupted>>
Retain == /\ phase = "Applying" /\ (current \/ IgnoreSourceFence)
          /\ phase' = "Retained" /\ retained' = TRUE
          /\ UNCHANGED <<current, privatePlan, selected, interrupted>>
Select == /\ (phase = "Retained" \/ (SelectBeforeRetention /\ phase = "Applying"))
          /\ (current \/ IgnoreSourceFence) /\ phase' = "Selected" /\ selected' = TRUE
          /\ UNCHANGED <<current, privatePlan, retained, interrupted>>
Refuse == /\ phase \in {"Staging", "Staged", "Applying", "Retained"} /\ ~current
          /\ phase' = "Refused" /\ UNCHANGED <<current, privatePlan, retained, selected, interrupted>>
Interrupt == /\ phase \in {"Staging", "Applying", "Retained", "Selected"} /\ ~interrupted
             /\ phase' = "Interrupted" /\ interrupted' = TRUE
             /\ UNCHANGED <<current, privatePlan, retained, selected>>
Resume == /\ phase = "Interrupted"
          /\ phase' = IF selected THEN "Selected" ELSE IF privatePlan THEN "Staged" ELSE "Legacy"
          /\ UNCHANGED <<current, privatePlan, retained, selected, interrupted>>
ReadBack == /\ phase = "Selected" /\ phase' = "Complete"
            /\ UNCHANGED <<current, privatePlan, retained, selected, interrupted>>
Done == /\ phase \in {"Refused", "Complete"} /\ UNCHANGED vars
Next == Stage \/ KeepPlan \/ Change \/ Apply \/ Retain \/ Select \/ Refuse \/ Interrupt \/ Resume \/ ReadBack \/ Done
SelectionBindsCurrentSource == ~selected \/ current
SelectionRequiresRetention == ~selected \/ (privatePlan /\ retained)
=============================================================================
