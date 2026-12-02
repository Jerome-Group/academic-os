--------------------- MODULE CanonicalContextConformance ---------------------
CONSTANT Fault
VARIABLES phase, authority, entry, completeInventory, scopedContext,
          auditSupported, structuralAudit, historyRecorded
vars == <<phase, authority, entry, completeInventory, scopedContext,
          auditSupported, structuralAudit, historyRecorded>>
Authorities == {"legacy-nine", "four-record-nine", "native-eight",
                "native-nine-incomplete", "native-nine-complete", "mixed"}
MountedAudit == {"audit", "cohort-audit"}
AuditEntries == MountedAudit \cup {"drive-audit"}
Entries == {"inspect", "validate"} \cup AuditEntries

Init == /\ phase = "observed" /\ authority \in Authorities /\ entry \in Entries
        /\ completeInventory \in BOOLEAN
        /\ scopedContext = FALSE /\ auditSupported = FALSE
        /\ structuralAudit = FALSE /\ historyRecorded = FALSE

ContextEligible == authority = "native-nine-complete"
LegacyAudit == authority \in {"legacy-nine", "four-record-nine"}
StructuralEligible == ContextEligible /\ entry \in MountedAudit /\ completeInventory

Report == /\ phase = "observed" /\ phase' = "reported"
          /\ scopedContext' = (ContextEligible
             \/ (Fault = "trust-version"
                 /\ authority \in {"legacy-nine", "four-record-nine", "native-nine-incomplete"}))
          /\ auditSupported' = (entry \in AuditEntries
             /\ (LegacyAudit \/ (Fault = "equate-audit" /\ ContextEligible)))
          /\ structuralAudit' = (StructuralEligible
             \/ (Fault = "ignore-inventory" /\ ContextEligible /\ entry \in AuditEntries))
          /\ historyRecorded' = (auditSupported'
             \/ (Fault = "record-partial-history" /\ structuralAudit'))
          /\ UNCHANGED <<authority, entry, completeInventory>>

Done == phase = "reported" /\ UNCHANGED vars
Next == Report \/ Done

ContextRequiresValidatedSelection == phase = "reported" => scopedContext = ContextEligible
ScopedContextDoesNotGrantFullAudit == phase = "reported" /\ entry \in AuditEntries
                                     => auditSupported = LegacyAudit
StructuralAuditRequiresMountedCoverage == phase = "reported" => structuralAudit = StructuralEligible
PartialAuditDoesNotRecordHistory == structuralAudit => ~historyRecorded
=============================================================================
