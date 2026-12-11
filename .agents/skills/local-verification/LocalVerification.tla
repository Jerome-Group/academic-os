------------------------- MODULE LocalVerification -------------------------
CONSTANT TrustStale
VARIABLES phase, fresh, cleanScan, passedGate, approved
vars == <<phase, fresh, cleanScan, passedGate, approved>>

Init == /\ phase = "new"
        /\ fresh = TRUE
        /\ cleanScan = FALSE
        /\ passedGate = FALSE
        /\ approved = FALSE

Start == /\ phase = "new"
         /\ phase' = IF fresh THEN "running" ELSE "refused"
         /\ UNCHANGED <<fresh, cleanScan, passedGate, approved>>

Shift == /\ phase \in {"new", "running", "observed"}
         /\ fresh
         /\ fresh' = FALSE
         /\ UNCHANGED <<phase, cleanScan, passedGate, approved>>

Observe == /\ phase = "running"
           /\ cleanScan' \in BOOLEAN
           /\ passedGate' \in BOOLEAN
           /\ phase' = "observed"
           /\ UNCHANGED <<fresh, approved>>

Publish == /\ phase = "observed"
           /\ approved' = cleanScan /\ passedGate /\ (fresh \/ TrustStale)
           /\ phase' = IF approved' THEN "registered" ELSE "refused"
           /\ UNCHANGED <<fresh, cleanScan, passedGate>>

Retry == /\ phase = "refused"
         /\ phase' = "new"
         /\ fresh' = TRUE
         /\ cleanScan' = FALSE
         /\ passedGate' = FALSE
         /\ UNCHANGED approved

Next == Start \/ Shift \/ Observe \/ Publish \/ Retry
FreshCleanPass == approved => fresh /\ cleanScan /\ passedGate
=============================================================================
