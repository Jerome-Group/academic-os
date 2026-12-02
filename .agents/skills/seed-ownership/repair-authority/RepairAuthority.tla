------------------------- MODULE RepairAuthority -------------------------
EXTENDS Naturals

CONSTANT AbstractOmission
VARIABLE s

Modes == {"apply", "resume", "completed-replay"}
Authority == {"legacy", "selected", "generated", "unavailable"}
MountRoots == {"pinned", "replaced"}
DriveIdentities == {"audited", "changed"}
Destinations == {"ordinary", "authority", "unobserved"}
RecoveryLocations == {"bound", "moved", "unavailable"}
RecoveryWriteCount == 2
OperationCount == 2

Init ==
    \E mode \in Modes, exact \in BOOLEAN:
      s = [phase |-> "plan", mode |-> mode, exact |-> exact,
           moduleOwner |-> FALSE, changeSetOwner |-> FALSE,
           root |-> "unread", observed |-> "unread",
           recoveryStarted |-> FALSE, legacyAtRecovery |-> TRUE,
           recoveryWrites |-> 0, freshAtRecoveryWrites |-> TRUE,
           recoveryLocation |-> "bound", boundAtRecoveryWrites |-> TRUE,
           pinnedAtRecoveryWrites |-> TRUE, destination |-> "ordinary",
           safeAtEachOperation |-> TRUE, recoveryVerified |-> FALSE, applied |-> 0,
           freshAtEachOperation |-> TRUE, pinnedAtEachOperation |-> TRUE,
           finalDrive |-> "unread", finalMount |-> "unread", appended |-> FALSE]

CheckPlan ==
    /\ s.phase = "plan"
    /\ s' = [s EXCEPT !.phase = IF s.exact \/ AbstractOmission = "plan"
                                THEN "resolve-root" ELSE "refused"]

PinRoot ==
    /\ s.phase = "resolve-root"
    /\ \E canonical \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF canonical THEN "module-owner" ELSE "refused",
                        !.root = IF canonical THEN "pinned" ELSE "unread"]

AcquireModuleOwner ==
    /\ s.phase = "module-owner"
    /\ \E held \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF held \/ AbstractOmission = "module-owner"
                                  THEN "owner-root" ELSE "refused",
                        !.moduleOwner = held]

ConfirmOwnedRoot ==
    /\ s.phase = "owner-root"
    /\ \E root \in MountRoots:
         s' = [s EXCEPT !.phase = IF root = "pinned" THEN "change-set-owner" ELSE "refused",
                        !.root = root]

AcquireChangeSetOwner ==
    /\ s.phase = "change-set-owner"
    /\ \E held \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF held THEN "admission" ELSE "refused",
                        !.changeSetOwner = held]

ObserveAdmission ==
    /\ s.phase = "admission"
    /\ \E root \in MountRoots, shape \in Authority:
         s' = [s EXCEPT !.phase = IF root = "pinned" THEN "admission-read" ELSE "refused",
                        !.root = root, !.observed = shape]

RefuseAdmission ==
    /\ s.phase = "admission-read"
    /\ s.observed # "legacy"
    /\ AbstractOmission # "authority" \/ s.mode = "completed-replay"
    /\ s' = [s EXCEPT !.phase = "refused"]

BeginRecovery ==
    /\ s.phase = "admission-read"
    /\ s.mode # "completed-replay"
    /\ s.observed = "legacy" \/ AbstractOmission = "authority"
    /\ s' = [s EXCEPT !.phase = "recovery", !.recoveryStarted = TRUE,
                      !.legacyAtRecovery = s.observed = "legacy"]

ReadCompleted ==
    /\ s.phase = "admission-read"
    /\ s.mode = "completed-replay"
    /\ s.observed = "legacy"
    /\ s' = [s EXCEPT !.phase = "final-recovery"]

ObserveRecoveryWrite ==
    /\ s.phase = "recovery"
    /\ s.recoveryWrites < RecoveryWriteCount
    /\ \E root \in MountRoots, shape \in Authority, location \in RecoveryLocations:
         s' = [s EXCEPT !.phase = "recovery-write", !.root = root,
                        !.observed = shape, !.recoveryLocation = location]

RecoveryWriteAllowed ==
    /\ s.root = "pinned" \/ AbstractOmission = "recovery-root"
    /\ s.observed = "legacy" \/ AbstractOmission = "recovery-authority"
    /\ s.recoveryLocation = "bound" \/ AbstractOmission = "recovery-destination"

RefuseRecoveryWrite ==
    /\ s.phase = "recovery-write"
    /\ ~RecoveryWriteAllowed
    /\ s' = [s EXCEPT !.phase = "refused"]

ApplyRecoveryWrite ==
    /\ s.phase = "recovery-write"
    /\ RecoveryWriteAllowed
    /\ s' = [s EXCEPT !.phase = "recovery", !.recoveryWrites = @ + 1,
                      !.freshAtRecoveryWrites = @ /\ s.observed = "legacy",
                      !.pinnedAtRecoveryWrites = @ /\ s.root = "pinned",
                      !.boundAtRecoveryWrites = @ /\ s.recoveryLocation = "bound"]

VerifyRecovery ==
    /\ s.phase = "recovery"
    /\ \E verified \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF verified THEN "recovery-read" ELSE "refused",
                        !.recoveryVerified = verified]

CheckRecoveryInventory ==
    /\ s.phase = "recovery-read"
    /\ \E root \in MountRoots, shape \in Authority, matches \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF root = "pinned" /\ shape = "legacy" /\ matches
                                  THEN "operation" ELSE "refused",
                        !.root = root, !.observed = shape]

ObservePendingOperation ==
    /\ s.phase = "operation"
    /\ \E root \in MountRoots, shape \in Authority, destination \in Destinations:
         s' = [s EXCEPT !.phase = "operation-read", !.root = root,
                        !.observed = shape, !.destination = destination]

LastOperation == s.applied = OperationCount - 1
OperationAllowed ==
    /\ s.root = "pinned" \/ (LastOperation /\ AbstractOmission = "second-root")
    /\ s.observed = "legacy" \/ (LastOperation /\ AbstractOmission = "second-authority")
    /\ s.destination = "ordinary" \/ AbstractOmission = "destination"

RefuseOperation ==
    /\ s.phase = "operation-read"
    /\ ~OperationAllowed
    /\ s' = [s EXCEPT !.phase = "refused"]

ApplyOperation ==
    /\ s.phase = "operation-read"
    /\ OperationAllowed
    /\ s' = [s EXCEPT !.phase = IF LastOperation THEN "final-recovery" ELSE "operation",
                      !.applied = @ + 1,
                      !.freshAtEachOperation = @ /\ s.observed = "legacy",
                      !.pinnedAtEachOperation = @ /\ s.root = "pinned",
                      !.safeAtEachOperation = @ /\ s.destination = "ordinary"]

ReverifyRecovery ==
    /\ s.phase = "final-recovery"
    /\ \E verified \in BOOLEAN:
         s' = [s EXCEPT !.phase = IF verified THEN "audit-source" ELSE "refused"]

ObserveAuditSource ==
    /\ s.phase = "audit-source"
    /\ \E root \in MountRoots, shape \in Authority:
         s' = [s EXCEPT !.phase = IF root = "pinned" /\ shape = "legacy"
                                  THEN "audit" ELSE "refused",
                        !.root = root, !.observed = shape]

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
    /\ \E root \in MountRoots, identity \in DriveIdentities, shape \in Authority:
         s' = [s EXCEPT !.phase = "settlement-read", !.root = root,
                        !.finalDrive = identity, !.finalMount = shape]

DriveMatches == s.finalDrive = "audited" \/ AbstractOmission = "drive-binding"
MountIsLegacy == s.finalMount = "legacy" \/ AbstractOmission = "mounted-authority"
CanComplete == s.root = "pinned" /\ DriveMatches /\ MountIsLegacy

RefuseSettlement ==
    /\ s.phase = "settlement-read"
    /\ ~CanComplete
    /\ s' = [s EXCEPT !.phase = "refused"]

ConfirmSettlement ==
    /\ s.phase = "settlement-read"
    /\ CanComplete
    /\ s' = [s EXCEPT !.phase = "complete", !.appended = s.mode # "completed-replay"]

Done == s.phase \in {"complete", "refused"} /\ UNCHANGED s

Next == CheckPlan \/ PinRoot \/ AcquireModuleOwner \/ ConfirmOwnedRoot
        \/ AcquireChangeSetOwner \/ ObserveAdmission \/ RefuseAdmission
        \/ BeginRecovery \/ ReadCompleted
        \/ ObserveRecoveryWrite \/ RefuseRecoveryWrite \/ ApplyRecoveryWrite
        \/ VerifyRecovery \/ CheckRecoveryInventory
        \/ ObservePendingOperation \/ RefuseOperation \/ ApplyOperation \/ ReverifyRecovery
        \/ ObserveAuditSource \/ AuditDrive \/ RecheckDrive \/ ObserveSettlement
        \/ RefuseSettlement \/ ConfirmSettlement \/ Done

Writes == s.recoveryStarted \/ s.applied > 0 \/ s.appended
ExactBeforeEffects == Writes => s.exact
LegacyBeforeEffects == s.recoveryStarted => s.legacyAtRecovery
ModuleAndChangeSetOwnersBeforeWrites == Writes => s.moduleOwner /\ s.changeSetOwner
FreshLegacyBeforeRecoveryWrite == s.freshAtRecoveryWrites
PinnedRootBeforeRecoveryWrite == s.pinnedAtRecoveryWrites
BoundDestinationBeforeRecoveryWrite == s.boundAtRecoveryWrites
SafeDestinationBeforeOperation == s.safeAtEachOperation
FreshLegacyBeforeEachEffect == s.freshAtEachOperation
PinnedRootBeforeEachEffect == s.pinnedAtEachOperation
TargetEffectsRequireVerifiedRecovery == s.applied > 0 => s.recoveryVerified
CompletionUsesAuditedDrive == s.phase = "complete" => s.finalDrive = "audited"
CompletionRequiresLegacyMount == s.phase = "complete" => s.finalMount = "legacy"
CompletionRequiresPinnedRoot == s.phase = "complete" => s.root = "pinned"
CompletedReplayIsReadOnly == s.mode = "completed-replay" => ~Writes
=============================================================================
