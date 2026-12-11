------------------------- MODULE LocalVerification -------------------------
CONSTANTS TrustStale, IgnoreModels, IgnoreRuntime
VARIABLES phase, fresh, cleanScan, passedGate, modelProof, runtimeProof, approved
vars == <<phase, fresh, cleanScan, passedGate, modelProof, runtimeProof, approved>>
Evidence == {"current", "stale", "missing", "failed"}

Init == /\ phase = "new"
        /\ fresh = TRUE
        /\ cleanScan = FALSE
        /\ passedGate = FALSE
        /\ modelProof = "missing"
        /\ runtimeProof = "missing"
        /\ approved = FALSE

Start == /\ phase = "new"
         /\ phase' = IF fresh THEN "running" ELSE "refused"
         /\ UNCHANGED <<fresh, cleanScan, passedGate, modelProof, runtimeProof, approved>>

Shift == /\ phase \in {"new", "running", "observed"}
         /\ fresh
         /\ fresh' = FALSE
         /\ UNCHANGED <<phase, cleanScan, passedGate, modelProof, runtimeProof, approved>>

Observe == /\ phase = "running"
           /\ cleanScan' \in BOOLEAN
           /\ passedGate' \in BOOLEAN
           /\ modelProof' \in Evidence
           /\ runtimeProof' \in Evidence
           /\ phase' = "observed"
           /\ UNCHANGED <<fresh, approved>>

Publish == /\ phase = "observed"
           /\ approved' = cleanScan /\ passedGate /\ (fresh \/ TrustStale)
                          /\ (modelProof = "current" \/ IgnoreModels)
                          /\ (runtimeProof = "current" \/ IgnoreRuntime)
           /\ phase' = IF approved' THEN "registered" ELSE "refused"
           /\ UNCHANGED <<fresh, cleanScan, passedGate, modelProof, runtimeProof>>

Retry == /\ phase = "refused"
         /\ phase' = "new"
         /\ fresh' = TRUE
         /\ cleanScan' = FALSE
         /\ passedGate' = FALSE
         /\ modelProof' = "missing"
         /\ runtimeProof' = "missing"
         /\ UNCHANGED approved

Next == Start \/ Shift \/ Observe \/ Publish \/ Retry
FreshCleanPass == approved => fresh /\ cleanScan /\ passedGate
CompleteModels == approved => modelProof = "current"
CompleteRuntime == approved => runtimeProof = "current"
=============================================================================
