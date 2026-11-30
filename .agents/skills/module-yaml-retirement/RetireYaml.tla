---- MODULE RetireYaml ----
CONSTANTS IgnoreIndependentBackup, IgnoreEmptyPlan
VARIABLES phase, lineage, independent, hasSources, changed, backed, retired
vars == <<phase, lineage, independent, hasSources, changed, backed, retired>>
Init == /\ phase = "Requested" /\ lineage = FALSE /\ independent = FALSE
        /\ hasSources = FALSE /\ changed = FALSE /\ backed = FALSE /\ retired = FALSE
Observe == /\ phase = "Requested" /\ phase' = "Observed"
           /\ lineage' \in BOOLEAN /\ independent' \in BOOLEAN /\ hasSources' \in BOOLEAN
           /\ UNCHANGED <<changed, backed, retired>>
Stage == /\ phase = "Observed" /\ lineage /\ (independent \/ IgnoreIndependentBackup)
         /\ phase' = "Staged" /\ UNCHANGED <<lineage, independent, hasSources, changed, backed, retired>>
Change == /\ phase = "Staged" /\ changed' = TRUE /\ phase' = "Changed"
          /\ UNCHANGED <<lineage, independent, hasSources, backed, retired>>
ConfirmEmpty == /\ phase = "Staged" /\ ~hasSources /\ phase' = "Current"
                /\ UNCHANGED <<lineage, independent, hasSources, changed, backed, retired>>
Backup == /\ phase = "Staged" /\ (hasSources \/ IgnoreEmptyPlan)
          /\ backed' = TRUE /\ phase' = "Backed"
          /\ UNCHANGED <<lineage, independent, hasSources, changed, retired>>
Move == /\ phase = "Backed" /\ retired' = TRUE /\ phase' = "Retired"
        /\ UNCHANGED <<lineage, independent, hasSources, changed, backed>>
Refuse == /\ (phase = "Observed" /\ (~lineage \/ ~independent)) \/ phase = "Changed"
          /\ phase' = "Refused" /\ UNCHANGED <<lineage, independent, hasSources, changed, backed, retired>>
Done == phase \in {"Current", "Retired", "Refused"} /\ UNCHANGED vars
Next == Observe \/ Stage \/ Change \/ ConfirmEmpty \/ Backup \/ Move \/ Refuse \/ Done
RetirementRequiresLineage == retired => lineage /\ ~changed
RetirementRequiresIndependentBackup == retired => backed /\ independent
NoArtifactsForEmptyPlan == ~hasSources => ~backed /\ ~retired
====
