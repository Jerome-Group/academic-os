-------------------------- MODULE CurationHandoff --------------------------
EXTENDS Naturals

CONSTANTS MaxArrivals, MaxMissing, WorklistLimit, RetainBulk

VARIABLES phase, arrivals, missing, listed, listedMissing, omitted, bulk
vars == <<phase, arrivals, missing, listed, listedMissing, omitted, bulk>>

Min(x, y) == IF x < y THEN x ELSE y
ObservedList == Min(WorklistLimit, arrivals + missing)
ObservedMissing == ObservedList - Min(WorklistLimit, arrivals)
WithholdBulk == missing >= 2 /\ ~RetainBulk
Actionable == arrivals + IF missing < 2 THEN missing ELSE 0

Init ==
  /\ phase = "Pending"
  /\ arrivals = 0 /\ missing = 0
  /\ listed = 0 /\ listedMissing = 0 /\ omitted = 0 /\ bulk = 0

ObserveModule ==
  /\ phase = "Pending"
  /\ arrivals' \in 0..MaxArrivals /\ missing' \in 0..MaxMissing
  /\ phase' = "Observed"
  /\ UNCHANGED <<listed, listedMissing, omitted, bulk>>

PrepareDailyWorkOrder ==
  /\ phase = "Observed"
  /\ listed' = ObservedList - IF WithholdBulk THEN ObservedMissing ELSE 0
  /\ listedMissing' = IF WithholdBulk THEN 0 ELSE ObservedMissing
  /\ omitted' = arrivals + missing - ObservedList
       - IF WithholdBulk THEN missing - ObservedMissing ELSE 0
  /\ bulk' = IF WithholdBulk THEN missing ELSE 0
  /\ phase' = "Ready"
  /\ UNCHANGED <<arrivals, missing>>

Done == phase = "Ready" /\ UNCHANGED vars
Next == ObserveModule \/ PrepareDailyWorkOrder \/ Done

BulkRemainsObservation ==
  phase # "Ready" \/ missing < 2 \/ (listedMissing = 0 /\ bulk = missing)

SingleDepartureRemains ==
  phase # "Ready" \/ missing # 1 \/ (bulk = 0 /\ listedMissing = ObservedMissing)

PreservesCurrentItems ==
  phase # "Ready" \/ listed - listedMissing = Min(WorklistLimit, arrivals)

ActionableOverflowExact ==
  phase # "Ready" \/ (listed = Min(WorklistLimit, Actionable)
    /\ omitted = Actionable - listed)

=============================================================================
