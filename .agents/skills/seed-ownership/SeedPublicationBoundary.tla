----------------------------- MODULE SeedPublicationBoundary -----------------------------
CONSTANT SkipClaim
VARIABLES phase, owned, verified
vars == <<phase, owned, verified>>

Init == /\ phase = "Planned" /\ owned = FALSE /\ verified = FALSE

RememberClaim == /\ phase = "Planned"
                 /\ phase' = "StageCreated" /\ owned' \in BOOLEAN
                 /\ UNCHANGED verified

Stage == /\ phase = "StageCreated" /\ (owned \/ SkipClaim)
         /\ phase' = "Staged" /\ UNCHANGED <<owned, verified>>

Refuse == /\ phase = "StageCreated" /\ ~owned
          /\ phase' = "Refused" /\ UNCHANGED <<owned, verified>>

Publish == /\ phase = "Staged" /\ phase' = "Published"
           /\ UNCHANGED <<owned, verified>>

Verify == /\ phase = "Published" /\ phase' = "ReadBack" /\ verified' = TRUE
          /\ UNCHANGED owned

Clean == /\ phase = "ReadBack" /\ phase' = "Cleaned"
         /\ UNCHANGED <<owned, verified>>

Finish == /\ phase = "Cleaned" /\ phase' = "Complete"
           /\ UNCHANGED <<owned, verified>>

Done == phase \in {"Refused", "Complete"} /\ UNCHANGED vars
Next == RememberClaim \/ Stage \/ Refuse \/ Publish \/ Verify \/ Clean \/ Finish \/ Done
ClaimBeforeStageEffect == phase \in {"Planned", "StageCreated", "Refused"} \/ owned
CompletionRequiresReadback == phase # "Complete" \/ verified
=============================================================================
