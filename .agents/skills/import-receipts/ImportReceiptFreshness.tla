------------------------- MODULE ImportReceiptFreshness -------------------------
CONSTANT IgnoreFreshness
VARIABLES phase, source, lifecycle, window, status
vars == <<phase, source, lifecycle, window, status>>

Init == /\ phase = "Awaiting"
        /\ source = "unknown" /\ lifecycle = "unknown" /\ window = "unknown"
        /\ status = "unknown"

Observe == /\ phase = "Awaiting"
           /\ phase' = "Observed"
           /\ source' \in {"missing", "legacy", "invalid", "valid"}
           /\ lifecycle' \in {"running", "partial", "refused", "failed", "complete"}
           /\ window' \in {"scheduled", "missed"}
           /\ UNCHANGED status

Report == /\ phase = "Observed"
          /\ phase' = "Reported"
          /\ status' = IF source # "valid" THEN source
                        ELSE IF lifecycle # "complete" THEN lifecycle
                        ELSE IF window = "scheduled" \/ IgnoreFreshness THEN "current" ELSE "missed"
          /\ UNCHANGED <<source, lifecycle, window>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == Observe \/ Report \/ Done

CurrentRequiresVerifiedScheduledCompletion == status # "current" \/ (source = "valid" /\ lifecycle = "complete" /\ window = "scheduled")
UnavailableEvidenceRetainsItsStatus == phase # "Reported" \/ source = "valid" \/ status = source
UnfinishedEvidenceRetainsItsStatus == phase # "Reported" \/ source # "valid" \/ lifecycle = "complete" \/ status = lifecycle
=============================================================================
