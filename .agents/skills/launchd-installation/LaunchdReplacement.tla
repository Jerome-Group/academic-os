---------------------------- MODULE LaunchdReplacement ----------------------------
CONSTANTS IgnoreUnload, IgnoreRecoveryVacancy
VARIABLES phase, oldVisible, candidateVisible, plist
vars == <<phase, oldVisible, candidateVisible, plist>>

Init == /\ phase = "Installed" /\ oldVisible = TRUE
        /\ candidateVisible = FALSE /\ plist = "old"

RequestUnload == /\ phase = "Installed" /\ phase' = "Unloading"
                 /\ UNCHANGED <<oldVisible, candidateVisible, plist>>

ObserveAbsence == /\ phase = "Unloading" /\ oldVisible
                  /\ oldVisible' = FALSE
                  /\ UNCHANGED <<phase, candidateVisible, plist>>

RetainOld == /\ phase = "Unloading" /\ oldVisible
             /\ phase' = "Preserved"
             /\ UNCHANGED <<oldVisible, candidateVisible, plist>>

WriteReplacement == /\ phase = "Unloading" /\ (~oldVisible \/ IgnoreUnload)
                    /\ phase' = "Written" /\ plist' = "new"
                    /\ UNCHANGED <<oldVisible, candidateVisible>>

BootstrapSuccess == /\ phase = "Written" /\ phase' = "Replaced"
                    /\ candidateVisible' = TRUE
                    /\ UNCHANGED <<oldVisible, plist>>

BootstrapFailure == /\ phase = "Written" /\ phase' = "Recovery"
                    /\ candidateVisible' \in BOOLEAN
                    /\ plist' = "old" /\ UNCHANGED oldVisible

Recover == /\ phase = "Recovery"
           /\ phase' = IF ~candidateVisible \/ IgnoreRecoveryVacancy
                        THEN "Restored" ELSE "Preserved"
           /\ UNCHANGED <<oldVisible, candidateVisible, plist>>

Done == phase \in {"Replaced", "Restored", "Preserved"} /\ UNCHANGED vars
Next == RequestUnload \/ ObserveAbsence \/ RetainOld \/ WriteReplacement \/
        BootstrapSuccess \/ BootstrapFailure \/ Recover \/ Done

ReplacementRequiresUnload == plist # "new" \/ ~oldVisible
RecoveryRequiresVacancy == phase # "Restored" \/ ~candidateVisible
PreservesPriorPlistOnRefusal == phase # "Preserved" \/ plist = "old"
===================================================================================
