---------------------------- MODULE ActivityCloseout ----------------------------
CONSTANT IgnoreExactPlan
VARIABLES phase, plan, receipt
vars == <<phase, plan, receipt>>

Init == /\ phase = "Prepared"
        /\ plan = "unobserved"
        /\ receipt = "absent"

ReadPlan == /\ phase = "Prepared"
            /\ phase' = "Observed"
            /\ plan' \in {"exact", "changed", "old-release"}
            /\ UNCHANGED receipt

Check == /\ phase = "Observed"
         /\ phase' = IF plan = "exact" \/ (plan = "changed" /\ IgnoreExactPlan)
                     THEN "Admitted" ELSE "Refused"
         /\ UNCHANGED <<plan, receipt>>

Select == /\ phase = "Admitted"
          /\ phase' = "Selected"
          /\ UNCHANGED <<plan, receipt>>

Settle == /\ phase = "Selected"
          /\ phase' = "Reported" /\ receipt' = "original"
          /\ UNCHANGED plan

LaterSelection == /\ phase = "Reported"
                  /\ phase' = "LaterSelected"
                  /\ UNCHANGED <<plan, receipt>>

Replay == /\ phase = "LaterSelected"
          /\ phase' = "Replayed"
          /\ UNCHANGED <<plan, receipt>>

Done == phase \in {"Refused", "Replayed"} /\ UNCHANGED vars
Next == ReadPlan \/ Check \/ Select \/ Settle \/ LaterSelection \/ Replay \/ Done

PublishedNeedsRederivedPlan == phase \in {"Prepared", "Observed", "Refused"} \/ plan = "exact"
ReceiptFollowsSelection == receipt = "absent" \/ phase \in {"Reported", "LaterSelected", "Replayed"}
ReplayedReceiptStable == phase # "Replayed" \/ receipt = "original"
=============================================================================
