------------------------- MODULE RepairAuthority -------------------------
CONSTANT AbstractOmission
VARIABLE s

Modes == {"apply", "resume", "completed-replay"}
Authority == {"legacy", "selected", "generated", "unavailable"}
DriveIdentities == {"audited", "changed"}

Init ==
    \E mode \in Modes, exact \in BOOLEAN:
      s = [phase |-> "plan", mode |-> mode, exact |-> exact,
           observed |-> "unread", effects |-> FALSE, legacyAtEachEffect |-> TRUE,
           finalDrive |-> "unread", finalMount |-> "unread", appended |-> FALSE]

CheckPlan ==
    /\ s.phase = "plan"
    /\ s' = [s EXCEPT !.phase = IF s.exact \/ AbstractOmission = "plan"
                                THEN "admission" ELSE "refused"]

ObserveAdmission ==
    /\ s.phase = "admission"
    /\ \E shape \in Authority:
         s' = [s EXCEPT !.phase = "admission-read", !.observed = shape]

RefuseAdmission ==
    /\ s.phase = "admission-read"
    /\ s.observed # "legacy"
    /\ AbstractOmission # "authority" \/ s.mode = "completed-replay"
    /\ s' = [s EXCEPT !.phase = "refused"]

BeginRecovery ==
    /\ s.phase = "admission-read"
    /\ s.mode # "completed-replay"
    /\ s.observed = "legacy" \/ AbstractOmission = "authority"
    /\ s' = [s EXCEPT !.phase = "recovery", !.effects = TRUE,
                      !.legacyAtEachEffect = s.observed = "legacy"]

ReadCompleted ==
    /\ s.phase = "admission-read"
    /\ s.mode = "completed-replay"
    /\ s.observed = "legacy"
    /\ s' = [s EXCEPT !.phase = "audit-source"]

ObserveBeforeMutation ==
    /\ s.phase = "recovery"
    /\ \E shape \in Authority:
         s' = [s EXCEPT !.phase = "mutation-read", !.observed = shape]

RefuseMutation ==
    /\ s.phase = "mutation-read"
    /\ s.observed # "legacy"
    /\ AbstractOmission # "authority"
    /\ s' = [s EXCEPT !.phase = "refused"]

ApplyMutation ==
    /\ s.phase = "mutation-read"
    /\ s.observed = "legacy" \/ AbstractOmission = "authority"
    /\ s' = [s EXCEPT !.phase = "audit-source",
                      !.legacyAtEachEffect = @ /\ s.observed = "legacy"]

ObserveAuditSource ==
    /\ s.phase = "audit-source"
    /\ \E shape \in Authority:
         s' = [s EXCEPT !.phase = IF shape = "legacy" THEN "audit" ELSE "refused",
                        !.observed = shape]

AuditDrive ==
    /\ s.phase = "audit"
    /\ \E passes \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF passes THEN "drive-conformed" ELSE "refused"]

RecheckDrive ==
    /\ s.phase = "drive-conformed"
    /\ \E identity \in DriveIdentities:
         s' = [s EXCEPT !.phase = IF identity = "audited" THEN "drive-rechecked" ELSE "refused"]

ObserveSettlement ==
    /\ s.phase = "drive-rechecked"
    /\ \E identity \in DriveIdentities, shape \in Authority:
         s' = [s EXCEPT !.phase = "settlement-read", !.finalDrive = identity, !.finalMount = shape]

DriveMatches == s.finalDrive = "audited" \/ AbstractOmission = "drive-binding"
MountIsLegacy == s.finalMount = "legacy" \/ AbstractOmission = "mounted-authority"

RefuseSettlement ==
    /\ s.phase = "settlement-read"
    /\ ~(DriveMatches /\ MountIsLegacy)
    /\ s' = [s EXCEPT !.phase = "refused"]

ConfirmSettlement ==
    /\ s.phase = "settlement-read"
    /\ DriveMatches /\ MountIsLegacy
    /\ s' = [s EXCEPT !.phase = "complete", !.appended = s.mode # "completed-replay"]

Done == s.phase \in {"complete", "refused"} /\ UNCHANGED s

Next == CheckPlan \/ ObserveAdmission \/ RefuseAdmission \/ BeginRecovery
        \/ ReadCompleted \/ ObserveBeforeMutation \/ RefuseMutation \/ ApplyMutation
        \/ ObserveAuditSource \/ AuditDrive \/ RecheckDrive \/ ObserveSettlement
        \/ RefuseSettlement \/ ConfirmSettlement \/ Done

ExactBeforeEffects == s.effects => s.exact
LegacyBeforeEffects == s.effects => s.legacyAtEachEffect
CompletionUsesAuditedDrive == s.phase = "complete" => s.finalDrive = "audited"
CompletionRequiresLegacyMount == s.phase = "complete" => s.finalMount = "legacy"
CompletedReplayIsReadOnly == s.mode = "completed-replay" => ~s.effects /\ ~s.appended
=============================================================================
