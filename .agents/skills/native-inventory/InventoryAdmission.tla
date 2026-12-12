---------------------------- MODULE InventoryAdmission ----------------------------
CONSTANT AcceptChangedWalk

VARIABLES phase, bound, observations, fingerprint
vars == <<phase, bound, observations, fingerprint>>

Init == /\ phase = "AwaitingAdapter" /\ bound = FALSE
        /\ observations = "none" /\ fingerprint = FALSE

CheckAdapter == /\ phase = "AwaitingAdapter" /\ bound' \in BOOLEAN
                /\ phase' = IF bound' THEN "AdapterBound" ELSE "Unavailable"
                /\ UNCHANGED <<observations, fingerprint>>

RejectRoot == /\ phase = "AdapterBound" /\ phase' = "Refused"
              /\ UNCHANGED <<bound, observations, fingerprint>>

InvalidOutput == /\ phase \in {"AdapterBound", "FirstObserved", "CompareWalks"}
                 /\ phase' = "Refused"
                 /\ UNCHANGED <<bound, observations, fingerprint>>

FirstWalk == /\ phase = "AdapterBound" /\ phase' = "FirstObserved"
             /\ UNCHANGED <<bound, observations, fingerprint>>

SecondWalk == /\ phase = "FirstObserved" /\ phase' = "CompareWalks"
              /\ observations' \in {"equal", "changed", "partial"}
              /\ UNCHANGED <<bound, fingerprint>>

Report == /\ phase = "CompareWalks"
          /\ fingerprint' =
             (observations = "equal" \/ (AcceptChangedWalk /\ observations = "changed"))
          /\ phase' = IF fingerprint' THEN "Observed"
                      ELSE IF observations = "changed" THEN "Refused" ELSE "Incomplete"
          /\ UNCHANGED <<bound, observations>>

Done == phase \in {"Unavailable", "Observed", "Refused", "Incomplete"} /\ UNCHANGED vars
Next == CheckAdapter \/ RejectRoot \/ InvalidOutput \/ FirstWalk \/ SecondWalk \/ Report \/ Done
FingerprintRequiresBoundAdapter == ~fingerprint \/ bound
FingerprintRequiresEqualCompleteWalks == ~fingerprint \/ observations = "equal"
=============================================================================
