------------------------- MODULE SelectedMaintenance -------------------------
CONSTANTS IgnoreBefore, IgnoreAfter
VARIABLES phase, matches, dispatchedStale, protectedChange, verified
vars == <<phase, matches, dispatchedStale, protectedChange, verified>>
Init == /\ phase = "Prepared" /\ matches = TRUE
        /\ dispatchedStale = FALSE /\ protectedChange = FALSE /\ verified = FALSE
ChangeBefore == /\ phase = "Prepared" /\ matches
                /\ matches' = FALSE
                /\ UNCHANGED <<phase, dispatchedStale, protectedChange, verified>>
Dispatch == /\ phase = "Prepared"
            /\ phase' = IF matches \/ IgnoreBefore THEN "Child" ELSE "Refused"
            /\ dispatchedStale' = (~matches /\ IgnoreBefore)
            /\ UNCHANGED <<matches, protectedChange, verified>>
Child == /\ phase = "Child" /\ phase' = "Observed"
         /\ matches' \in BOOLEAN /\ protectedChange' \in BOOLEAN
         /\ UNCHANGED <<dispatchedStale, verified>>
Reconcile == /\ phase = "Observed" /\ phase' = "Done"
             /\ verified' = (IgnoreAfter \/ (matches /\ ~protectedChange))
             /\ UNCHANGED <<matches, dispatchedStale, protectedChange>>
Done == /\ phase \in {"Done", "Refused"} /\ UNCHANGED vars
Next == ChangeBefore \/ Dispatch \/ Child \/ Reconcile \/ Done
FreshDispatch == ~dispatchedStale
VerifiedBasis == verified => matches /\ ~protectedChange
=============================================================================
