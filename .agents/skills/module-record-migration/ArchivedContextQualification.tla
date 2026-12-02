-------------------- MODULE ArchivedContextQualification ----------------------
CONSTANT Omit
VARIABLES phase, archive, definition, proposal, authority
vars == <<phase, archive, definition, proposal, authority>>

Init == /\ phase = "ready" /\ archive = FALSE /\ definition = FALSE
        /\ proposal = FALSE /\ authority = "unadmitted"

Observe == /\ phase = "ready" /\ phase' = "observed"
           /\ archive' \in BOOLEAN /\ definition' \in BOOLEAN
           /\ proposal' \in BOOLEAN /\ UNCHANGED authority

Qualify == /\ phase = "observed"
           /\ phase' = IF archive /\ (definition \/ Omit = "definition")
                                    /\ (proposal \/ Omit = "proposal")
                        THEN "projected" ELSE "refused"
           /\ UNCHANGED <<archive, definition, proposal, authority>>

Done == phase \in {"projected", "refused"} /\ UNCHANGED vars
Next == Observe \/ Qualify \/ Done

ProjectionRequiresArchive == phase = "projected" => archive
ProjectionRequiresDetachedDefinition == phase = "projected" => definition
ProjectionRequiresExactReview == phase = "projected" => proposal
ProjectionRemainsUnadmitted == authority = "unadmitted"
=============================================================================
