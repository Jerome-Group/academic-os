------------------------- MODULE ImportReceiptFreshness -------------------------
CONSTANT IgnoreFreshness
VARIABLES phase, source, lifecycle, age, status
vars == <<phase, source, lifecycle, age, status>>

Init == /\ phase = "Awaiting"
        /\ source = "unknown" /\ lifecycle = "unknown" /\ age = "unknown"
        /\ status = "unknown"

Observe == /\ phase = "Awaiting"
           /\ phase' = "Observed"
           /\ source' \in {"missing", "invalid", "valid"}
           /\ lifecycle' \in {"running", "partial", "failed", "complete"}
           /\ age' \in {"recent", "old"}
           /\ UNCHANGED status

Report == /\ phase = "Observed"
          /\ phase' = "Reported"
          /\ status' = IF source # "valid" THEN source
                        ELSE IF lifecycle # "complete" THEN lifecycle
                        ELSE IF age = "recent" \/ IgnoreFreshness THEN "current" ELSE "stale"
          /\ UNCHANGED <<source, lifecycle, age>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == Observe \/ Report \/ Done

CurrentRequiresValidRecentCompletion == status # "current" \/ (source = "valid" /\ lifecycle = "complete" /\ age = "recent")
UnavailableEvidenceRetainsItsStatus == phase # "Reported" \/ source = "valid" \/ status = source
UnfinishedEvidenceRetainsItsStatus == phase # "Reported" \/ source # "valid" \/ lifecycle = "complete" \/ status = lifecycle
=============================================================================
