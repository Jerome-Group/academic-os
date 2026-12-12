----------------------- MODULE RepositoryRepairAdmission -----------------------
CONSTANTS AllowDetachedRepair, AllowInterruptedRepair
VARIABLES phase, branch, clean, current, baseline, pending, receipt
vars == <<phase, branch, clean, current, baseline, pending, receipt>>
Init == /\ phase = "Observed"
        /\ branch \in {"main", "detached", "feature"}
        /\ clean \in BOOLEAN /\ current \in BOOLEAN /\ baseline \in {"passed", "failed", "interrupted", "childInterrupted"}
        /\ pending \in BOOLEAN /\ (pending => branch # "feature")
        /\ receipt = "original"
Observe == /\ phase = "Observed"
           /\ phase' = IF pending THEN IF branch = "detached" THEN "Blocked" ELSE "RepairReady"
                       ELSE IF clean /\ current /\ branch \in {"main", "detached"}
                       THEN "Candidate" ELSE "Refused"
           /\ UNCHANGED <<branch, clean, current, baseline, pending, receipt>>
ResumeUnavailable == /\ phase = "Observed" /\ pending
                     /\ phase' = "Unavailable"
                     /\ UNCHANGED <<branch, clean, current, baseline, pending, receipt>>
Interrupted == baseline \in {"interrupted", "childInterrupted"}
Check == /\ phase = "Candidate"
         /\ phase' = CASE baseline = "passed" -> "Healthy"
                     [] Interrupted /\ ~AllowInterruptedRepair -> "Interrupted"
                     [] OTHER -> "FailedBaseline"
         /\ UNCHANGED <<branch, clean, current, baseline, pending, receipt>>
Authorize == /\ phase = "FailedBaseline"
             /\ phase' = IF branch = "detached" /\ ~AllowDetachedRepair
                         THEN "Blocked" ELSE "RepairReady"
             /\ UNCHANGED <<branch, clean, current, baseline, pending, receipt>>
Mutate == /\ phase = "RepairReady"
          /\ phase' = "RepairEffects" /\ receipt' = "changed"
          /\ UNCHANGED <<branch, clean, current, baseline, pending>>
Done == phase \in {"Healthy", "Refused", "Blocked", "Unavailable", "Interrupted", "RepairEffects"} /\ UNCHANGED vars
Next == Observe \/ ResumeUnavailable \/ Check \/ Authorize \/ Mutate \/ Done
DetachedBaselineNeverRepairs == branch = "detached" => phase \notin {"RepairReady", "RepairEffects"}
BaselineRequiresExactCleanMain == phase \in {"Candidate", "Healthy", "FailedBaseline", "Interrupted"} =>
                                 clean /\ current /\ branch \in {"main", "detached"}
InterruptedBaselineNeverRepairs == (~pending /\ Interrupted) =>
                                   phase \notin {"RepairReady", "RepairEffects"}
MutableFeatureRefused == branch = "feature" => phase \in {"Observed", "Refused"}
DetachedResumePreservesReceipt == ((pending /\ branch = "detached") \/ phase = "Unavailable") =>
                                  receipt = "original"
=============================================================================
