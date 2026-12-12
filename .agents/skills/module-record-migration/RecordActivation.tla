----------------------------- MODULE RecordActivation -----------------------------
CONSTANT IgnoreSourceFence, SelectBeforeRetention, IgnoreClosingSourceFence
VARIABLES phase, source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted
vars == <<phase, source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
SourceCurrent == source # "Changed"
Init == /\ phase = "Legacy" /\ source = "Original" /\ privatePlan = FALSE
        /\ retained = FALSE /\ selected = FALSE /\ sourceBoundAtSelection = FALSE
        /\ interrupted = FALSE
Stage == /\ phase = "Legacy" /\ phase' = "Staging"
         /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
KeepPlan == /\ phase = "Staging" /\ SourceCurrent /\ phase' = "Staged" /\ privatePlan' = TRUE
            /\ UNCHANGED <<source, retained, selected, sourceBoundAtSelection, interrupted>>
Change == /\ phase \in {"Staging", "Staged", "Applying", "Retained", "Selected"}
          /\ source = "Original" /\ source' = "Changed"
          /\ UNCHANGED <<phase, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
Apply == /\ phase = "Staged" /\ (SourceCurrent \/ IgnoreSourceFence)
         /\ phase' = "Applying"
         /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
Retain == /\ phase = "Applying" /\ (SourceCurrent \/ IgnoreSourceFence)
          /\ phase' = "Retained" /\ retained' = TRUE
          /\ UNCHANGED <<source, privatePlan, selected, sourceBoundAtSelection, interrupted>>
Select == /\ (phase = "Retained" \/ (SelectBeforeRetention /\ phase = "Applying"))
          /\ (SourceCurrent \/ IgnoreSourceFence) /\ phase' = "Selected" /\ selected' = TRUE
          /\ sourceBoundAtSelection' = SourceCurrent
          /\ UNCHANGED <<source, privatePlan, retained, interrupted>>
Refuse == /\ phase \in {"Staging", "Staged", "Applying", "Retained"} /\ ~SourceCurrent
          /\ phase' = "Refused"
          /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
Interrupt == /\ phase \in {"Staging", "Applying", "Retained", "Selected"} /\ ~interrupted
             /\ phase' = "Interrupted" /\ interrupted' = TRUE
             /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection>>
Resume == /\ phase = "Interrupted"
          /\ phase' = IF selected THEN IF SourceCurrent THEN "Selected" ELSE "RetryRefused"
                      ELSE IF privatePlan THEN "Staged" ELSE "Legacy"
          /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
RefuseReadBack == /\ phase = "Selected" /\ ~SourceCurrent /\ ~IgnoreClosingSourceFence
                  /\ phase' = "ReceiptWithheld"
                  /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
RetryChangedSource == /\ phase = "ReceiptWithheld" /\ ~SourceCurrent
                      /\ phase' = "RetryRefused"
                      /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
Restore == /\ phase \in {"ReceiptWithheld", "RetryRefused"} /\ ~SourceCurrent
           /\ phase' = "ReceiptWithheld" /\ source' = "Restored"
           /\ UNCHANGED <<privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
RetryExact == /\ phase = "ReceiptWithheld" /\ SourceCurrent /\ phase' = "Selected"
              /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
ReadBack == /\ phase = "Selected" /\ (SourceCurrent \/ IgnoreClosingSourceFence)
            /\ phase' = "Complete"
            /\ UNCHANGED <<source, privatePlan, retained, selected, sourceBoundAtSelection, interrupted>>
Done == /\ phase \in {"Refused", "ReceiptWithheld", "RetryRefused", "Complete"} /\ UNCHANGED vars
Next == Stage \/ KeepPlan \/ Change \/ Apply \/ Retain \/ Select \/ Refuse \/ Interrupt \/ Resume
        \/ RefuseReadBack \/ RetryChangedSource \/ Restore \/ RetryExact \/ ReadBack \/ Done
SelectionBindsCurrentSource == ~selected \/ sourceBoundAtSelection
SelectionRequiresRetention == ~selected \/ (privatePlan /\ retained)
ReceiptBindsCurrentSource == phase # "Complete" \/ SourceCurrent
=============================================================================
