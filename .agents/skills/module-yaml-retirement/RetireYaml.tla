---- MODULE RetireYaml ----
CONSTANT IgnoreIndependentBackup
VARIABLES phase, lineage, independent, changed, backed, retired
vars == <<phase, lineage, independent, changed, backed, retired>>
Init == /\ phase = "Requested" /\ lineage = FALSE /\ independent = FALSE
        /\ changed = FALSE /\ backed = FALSE /\ retired = FALSE
Observe == /\ phase = "Requested" /\ phase' = "Observed"
           /\ lineage' \in BOOLEAN /\ independent' \in BOOLEAN
           /\ UNCHANGED <<changed, backed, retired>>
Stage == /\ phase = "Observed" /\ lineage /\ (independent \/ IgnoreIndependentBackup)
         /\ phase' = "Staged" /\ UNCHANGED <<lineage, independent, changed, backed, retired>>
Change == /\ phase = "Staged" /\ changed' = TRUE /\ phase' = "Changed"
          /\ UNCHANGED <<lineage, independent, backed, retired>>
Backup == /\ phase = "Staged" /\ backed' = TRUE /\ phase' = "Backed"
          /\ UNCHANGED <<lineage, independent, changed, retired>>
Move == /\ phase = "Backed" /\ retired' = TRUE /\ phase' = "Retired"
        /\ UNCHANGED <<lineage, independent, changed, backed>>
Refuse == /\ (phase = "Observed" /\ (~lineage \/ ~independent)) \/ phase = "Changed"
          /\ phase' = "Refused" /\ UNCHANGED <<lineage, independent, changed, backed, retired>>
Done == phase \in {"Retired", "Refused"} /\ UNCHANGED vars
Next == Observe \/ Stage \/ Change \/ Backup \/ Move \/ Refuse \/ Done
RetirementRequiresLineage == retired => lineage /\ ~changed
RetirementRequiresIndependentBackup == retired => backed /\ independent
====
