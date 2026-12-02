--------------------- MODULE CanonicalContextConformance ---------------------
CONSTANT Fault
VARIABLES phase, authority, entry, scopedContext, auditSupported
vars == <<phase, authority, entry, scopedContext, auditSupported>>
Authorities == {"legacy-nine", "four-record-nine", "native-eight",
                "native-nine-incomplete", "native-nine-complete", "mixed"}
Entries == {"inspect", "validate", "audit"}

Init == /\ phase = "observed" /\ authority \in Authorities /\ entry \in Entries
        /\ scopedContext = FALSE /\ auditSupported = FALSE

ContextEligible == authority = "native-nine-complete"
LegacyAudit == authority \in {"legacy-nine", "four-record-nine"}

Report == /\ phase = "observed" /\ phase' = "reported"
          /\ scopedContext' = (ContextEligible
             \/ (Fault = "trust-version"
                 /\ authority \in {"legacy-nine", "four-record-nine", "native-nine-incomplete"}))
          /\ auditSupported' = (entry = "audit"
             /\ (LegacyAudit \/ (Fault = "equate-audit" /\ ContextEligible)))
          /\ UNCHANGED <<authority, entry>>

Done == phase = "reported" /\ UNCHANGED vars
Next == Report \/ Done

ContextRequiresValidatedSelection == phase = "reported" => scopedContext = ContextEligible
ScopedContextDoesNotGrantFullAudit == phase = "reported" /\ entry = "audit"
                                     => auditSupported = LegacyAudit
=============================================================================
