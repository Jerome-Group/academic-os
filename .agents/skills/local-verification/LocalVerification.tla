------------------------- MODULE LocalVerification -------------------------
CONSTANTS TrustStale, IgnoreModels, IgnoreRuntime, IgnoreTemplate
VARIABLES phase, fresh, cleanScan, passedGate, modelProof, runtimeProof, templateProof, approved
vars == <<phase, fresh, cleanScan, passedGate, modelProof, runtimeProof, templateProof, approved>>
Evidence == {"current", "stale", "missing", "failed"}

Init == /\ phase = "new"
        /\ fresh = TRUE
        /\ cleanScan = FALSE
        /\ passedGate = FALSE
        /\ modelProof = "missing"
        /\ runtimeProof = "missing"
        /\ templateProof = FALSE
        /\ approved = FALSE

Start == /\ phase = "new"
         /\ phase' = IF fresh THEN "running" ELSE "refused"
         /\ UNCHANGED <<fresh, cleanScan, passedGate, modelProof, runtimeProof, templateProof, approved>>

Shift == /\ phase \in {"new", "running", "observed"}
         /\ fresh
         /\ fresh' = FALSE
         /\ UNCHANGED <<phase, cleanScan, passedGate, modelProof, runtimeProof, templateProof, approved>>

Observe == /\ phase = "running"
           /\ cleanScan' \in BOOLEAN
           /\ passedGate' \in BOOLEAN
           /\ modelProof' \in Evidence
           /\ runtimeProof' \in Evidence
           /\ templateProof' \in BOOLEAN
           /\ phase' = IF cleanScan' /\ passedGate' THEN "observed" ELSE "refused"
           /\ UNCHANGED <<fresh, approved>>

Admit ==   /\ phase = "observed"
           /\ approved' = cleanScan /\ passedGate /\ (fresh \/ TrustStale)
                          /\ (modelProof = "current" \/ IgnoreModels)
                          /\ (runtimeProof = "current" \/ IgnoreRuntime)
                          /\ (templateProof \/ IgnoreTemplate)
           /\ phase' = IF approved' THEN "admitted" ELSE "refused"
           /\ UNCHANGED <<fresh, cleanScan, passedGate, modelProof, runtimeProof, templateProof>>

Retry == /\ phase = "refused"
         /\ phase' = "new"
         /\ fresh' = TRUE
         /\ cleanScan' = FALSE
         /\ passedGate' = FALSE
         /\ modelProof' = "missing"
         /\ runtimeProof' = "missing"
         /\ templateProof' = FALSE
         /\ UNCHANGED approved

Next == Start \/ Shift \/ Observe \/ Admit \/ Retry
FreshCleanPass == approved => fresh /\ cleanScan /\ passedGate
CompleteModels == approved => modelProof = "current"
CompleteRuntime == approved => runtimeProof = "current"
CompleteTemplate == approved => templateProof
=============================================================================
