----------------------- MODULE RepositoryRepairAdmission -----------------------
CONSTANT AllowDetachedRepair
VARIABLES phase, branch, clean, current, passed, pending, receipt
vars == <<phase, branch, clean, current, passed, pending, receipt>>
Init == /\ phase = "Observed"
        /\ branch \in {"main", "detached", "feature"}
        /\ clean \in BOOLEAN /\ current \in BOOLEAN /\ passed \in BOOLEAN
        /\ pending \in BOOLEAN /\ (pending => branch # "feature")
        /\ receipt = "original"
Observe == /\ phase = "Observed"
           /\ phase' = IF pending THEN IF branch = "detached" THEN "Blocked" ELSE "RepairReady"
                       ELSE IF clean /\ current /\ branch \in {"main", "detached"}
                       THEN "Candidate" ELSE "Refused"
           /\ UNCHANGED <<branch, clean, current, passed, pending, receipt>>
ResumeUnavailable == /\ phase = "Observed" /\ pending
                     /\ phase' = "Unavailable"
                     /\ UNCHANGED <<branch, clean, current, passed, pending, receipt>>
Check == /\ phase = "Candidate"
         /\ phase' = IF passed THEN "Healthy" ELSE "FailedBaseline"
         /\ UNCHANGED <<branch, clean, current, passed, pending, receipt>>
Authorize == /\ phase = "FailedBaseline"
             /\ phase' = IF branch = "detached" /\ ~AllowDetachedRepair
                         THEN "Blocked" ELSE "RepairReady"
             /\ UNCHANGED <<branch, clean, current, passed, pending, receipt>>
Mutate == /\ phase = "RepairReady"
          /\ phase' = "RepairEffects" /\ receipt' = "changed"
          /\ UNCHANGED <<branch, clean, current, passed, pending>>
Done == phase \in {"Healthy", "Refused", "Blocked", "Unavailable", "RepairEffects"} /\ UNCHANGED vars
Next == Observe \/ ResumeUnavailable \/ Check \/ Authorize \/ Mutate \/ Done
DetachedBaselineNeverRepairs == branch = "detached" => phase \notin {"RepairReady", "RepairEffects"}
BaselineRequiresExactCleanMain == phase \in {"Candidate", "Healthy", "FailedBaseline"} =>
                                 clean /\ current /\ branch \in {"main", "detached"}
MutableFeatureRefused == branch = "feature" => phase \in {"Observed", "Refused"}
DetachedResumePreservesReceipt == ((pending /\ branch = "detached") \/ phase = "Unavailable") =>
                                  receipt = "original"
=============================================================================
