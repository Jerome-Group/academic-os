---------------------------- MODULE ActivityCloseout ----------------------------
CONSTANTS IgnoreExactPlan, IgnoreRelease
VARIABLES phase, plan, receipt
vars == <<phase, plan, receipt>>

Init == /\ phase = "Prepared"
        /\ plan = "unobserved"
        /\ receipt = "absent"

ReadPlan == /\ phase = "Prepared"
            /\ phase' = "Observed"
            /\ plan' \in {"exact", "changed", "old-release"}
            /\ UNCHANGED receipt

CheckRelease == /\ phase = "Observed"
                /\ phase' = IF plan = "old-release" /\ ~IgnoreRelease
                            THEN "RefusedRelease" ELSE "ReleaseAccepted"
                /\ UNCHANGED <<plan, receipt>>

Rederive == /\ phase = "ReleaseAccepted"
            /\ phase' = IF plan = "changed" /\ ~IgnoreExactPlan
                        THEN "RefusedPlan" ELSE "Admitted"
            /\ UNCHANGED <<plan, receipt>>

Select == /\ phase = "Admitted"
          /\ phase' = "Selected"
          /\ UNCHANGED <<plan, receipt>>

Settle == /\ phase = "Selected"
          /\ phase' = "Reported" /\ receipt' = "original"
          /\ UNCHANGED plan

BeginStaleClose == /\ phase = "Selected"
                   /\ phase' = "ReconcilingStaleClose"
                   /\ UNCHANGED <<plan, receipt>>

SettleBeforeStaleRefusal == /\ phase = "ReconcilingStaleClose"
                            /\ phase' = "SettledBeforeStaleRefusal"
                            /\ receipt' = "original"
                            /\ UNCHANGED plan

RefuseStaleClose == /\ phase = "SettledBeforeStaleRefusal"
                    /\ phase' = "StaleRefused"
                    /\ UNCHANGED <<plan, receipt>>

RetryOriginal == /\ phase = "StaleRefused"
                 /\ phase' = "Reported"
                 /\ UNCHANGED <<plan, receipt>>

LaterSelection == /\ phase = "Reported"
                  /\ phase' = "LaterSelected"
                  /\ UNCHANGED <<plan, receipt>>

Replay == /\ phase = "LaterSelected"
          /\ phase' = "Replayed"
          /\ UNCHANGED <<plan, receipt>>

Done == phase \in {"RefusedRelease", "RefusedPlan", "Replayed"} /\ UNCHANGED vars
Next == ReadPlan \/ CheckRelease \/ Rederive \/ Select \/ Settle \/ BeginStaleClose
        \/ SettleBeforeStaleRefusal \/ RefuseStaleClose \/ RetryOriginal \/ LaterSelection \/ Replay \/ Done

RederivationRequiresActiveRelease == plan # "old-release" \/ phase \in {"Observed", "RefusedRelease"}
PublishedNeedsRederivedPlan == phase \in {"Prepared", "Observed", "ReleaseAccepted", "RefusedRelease", "RefusedPlan"}
                              \/ plan # "changed"
ReceiptFollowsSelection == receipt = "absent"
                           \/ phase \in {"Reported", "SettledBeforeStaleRefusal", "StaleRefused", "LaterSelected", "Replayed"}
StaleRefusalFollowsSettlement == phase # "StaleRefused" \/ receipt = "original"
ReplayedReceiptStable == phase # "Replayed" \/ receipt = "original"
=============================================================================
