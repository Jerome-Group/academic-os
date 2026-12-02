------------------------- MODULE SelectedMaintenance -------------------------
CONSTANTS IgnoreBefore, IgnoreAfter, IgnoreGeneratedReadback, AllowGeneratedChild
VARIABLES phase, authority, matches, dispatchedStale, protectedChange, verified
vars == <<phase, authority, matches, dispatchedStale, protectedChange, verified>>

Init == /\ phase = "Prepared"
        /\ authority \in {"Legacy", "Selected", "Generated", "Competing"}
        /\ matches = (authority /= "Competing")
        /\ dispatchedStale = FALSE /\ protectedChange = FALSE /\ verified = FALSE

ChangeBefore == /\ phase = "Prepared" /\ matches
                /\ matches' = FALSE
                /\ UNCHANGED <<phase, authority, dispatchedStale, protectedChange, verified>>

Dispatch == /\ phase = "Prepared"
            /\ \/ authority \in {"Legacy", "Selected"}
               \/ (authority = "Generated" /\ AllowGeneratedChild)
            /\ phase' = IF matches \/ IgnoreBefore THEN "Child" ELSE "Refused"
            /\ dispatchedStale' = (~matches /\ IgnoreBefore)
            /\ UNCHANGED <<authority, matches, protectedChange, verified>>

ObserveGenerated == /\ phase = "Prepared" /\ authority = "Generated"
                    /\ phase' = IF matches \/ IgnoreGeneratedReadback THEN "ReadOnly" ELSE "Refused"
                    /\ UNCHANGED <<authority, matches, dispatchedStale, protectedChange, verified>>

RefuseCompeting == /\ phase = "Prepared" /\ authority = "Competing"
                   /\ phase' = "Refused"
                   /\ UNCHANGED <<authority, matches, dispatchedStale, protectedChange, verified>>

Child == /\ phase = "Child" /\ phase' = "Observed"
         /\ matches' \in BOOLEAN /\ protectedChange' \in BOOLEAN
         /\ UNCHANGED <<authority, dispatchedStale, verified>>

Reconcile == /\ phase = "Observed" /\ phase' = "Done"
             /\ verified' = (IgnoreAfter \/ (matches /\ ~protectedChange))
             /\ UNCHANGED <<authority, matches, dispatchedStale, protectedChange>>

Done == /\ phase \in {"Done", "ReadOnly", "Refused"} /\ UNCHANGED vars

Next == ChangeBefore \/ Dispatch \/ ObserveGenerated \/ RefuseCompeting \/ Child \/ Reconcile \/ Done
FreshDispatch == ~dispatchedStale
VerifiedBasis == verified => matches /\ ~protectedChange
CurrentGeneratedReport == phase = "ReadOnly" => authority = "Generated" /\ matches
GeneratedAuthorityIsReadOnly == authority \in {"Generated", "Competing"} =>
                                 phase \notin {"Child", "Observed", "Done"}
=============================================================================
