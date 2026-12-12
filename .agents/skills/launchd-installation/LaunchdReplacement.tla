---------------------------- MODULE LaunchdReplacement ----------------------------
CONSTANTS IgnoreUnload, IgnoreRecoveryVacancy
VARIABLES phase, oldVisible, recoveryVacancyUnconfirmed, plist
vars == <<phase, oldVisible, recoveryVacancyUnconfirmed, plist>>

Init == /\ phase = "Installed" /\ oldVisible = TRUE
        /\ recoveryVacancyUnconfirmed = FALSE /\ plist = "old"

RequestUnload == /\ phase = "Installed" /\ phase' = "Unloading"
                 /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

ObserveAbsence == /\ phase = "Unloading" /\ oldVisible
                  /\ oldVisible' = FALSE
                  /\ UNCHANGED <<phase, recoveryVacancyUnconfirmed, plist>>

RetainOld == /\ phase = "Unloading" /\ oldVisible
             /\ phase' = "Preserved"
             /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

WriteReplacement == /\ phase = "Unloading" /\ (~oldVisible \/ IgnoreUnload)
                    /\ phase' = "Written" /\ plist' = "new"
                    /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed>>

WriteFailure == /\ phase = "Unloading" /\ ~oldVisible
                /\ phase' = "WriteFailed" /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

BootstrapSuccess == /\ phase = "Written" /\ phase' = "Replaced"
                    /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

BootstrapFailure == /\ phase = "Written" /\ phase' = "Recovery"
                    /\ recoveryVacancyUnconfirmed' \in BOOLEAN
                    /\ plist' = "old" /\ UNCHANGED oldVisible

RefuseRecovery == /\ phase = "Recovery" /\ recoveryVacancyUnconfirmed
                  /\ phase' = "Preserved"
                  /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

RestartPrior == /\ \/ phase = "WriteFailed"
                   \/ /\ phase = "Recovery"
                      /\ (~recoveryVacancyUnconfirmed \/ IgnoreRecoveryVacancy)
                /\ phase' = "RestartingPrior"
                /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

ObservePriorBootstrap == /\ phase = "RestartingPrior"
                         /\ phase' \in {"Restored", "RestartFailed"}
                         /\ UNCHANGED <<oldVisible, recoveryVacancyUnconfirmed, plist>>

Done == phase \in {"Replaced", "Restored", "Preserved", "RestartFailed"} /\ UNCHANGED vars
Next == RequestUnload \/ ObserveAbsence \/ RetainOld \/ WriteReplacement \/ WriteFailure \/
        BootstrapSuccess \/ BootstrapFailure \/ RefuseRecovery \/ RestartPrior \/
        ObservePriorBootstrap \/ Done

ReplacementRequiresUnload == plist # "new" \/ ~oldVisible
RecoveryRequiresVacancy == phase = "RestartingPrior" => (~oldVisible /\ ~recoveryVacancyUnconfirmed)
PreservesPriorPlistOnRefusal == phase \in {"Preserved", "RestartFailed"} => plist = "old"
===================================================================================
