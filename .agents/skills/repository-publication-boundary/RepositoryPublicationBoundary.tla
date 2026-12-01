------------------ MODULE RepositoryPublicationBoundary ------------------
CONSTANTS AllowNeighbor, SkipContent
VARIABLES phase, placement, courseworkMatch, credentialMatch, academic, secret
vars == <<phase, placement, courseworkMatch, credentialMatch, academic, secret>>

Init == /\ phase = "Pending"
        /\ placement = "unknown"
        /\ courseworkMatch = FALSE /\ credentialMatch = FALSE
        /\ academic = FALSE /\ secret = FALSE

Observe == /\ phase = "Pending" /\ phase' = "Observed"
           /\ placement' \in {"distributed", "neighbor", "module"}
           /\ courseworkMatch' \in BOOLEAN /\ credentialMatch' \in BOOLEAN
           /\ UNCHANGED <<academic, secret>>

Classify == /\ phase = "Observed" /\ phase' = "Classified"
            /\ academic' = \/ placement = "module"
                           \/ (placement = "neighbor" /\ ~AllowNeighbor)
                           \/ (courseworkMatch /\ ~(placement = "distributed" /\ SkipContent))
            /\ secret' = credentialMatch
            /\ UNCHANGED <<placement, courseworkMatch, credentialMatch>>

Done == phase = "Classified" /\ UNCHANGED vars
Next == Observe \/ Classify \/ Done

ExactPathOnly == phase # "Classified" \/ placement = "distributed" \/ academic
ContentStillScanned == phase # "Classified" \/ ~courseworkMatch \/ academic
CredentialStillScanned == phase # "Classified" \/ secret = credentialMatch
CleanDistributedAssetPasses ==
  phase # "Classified" \/ placement # "distributed" \/ courseworkMatch \/ ~academic
=========================================================================
