------------------------------- MODULE Finish -------------------------------
EXTENDS Naturals

CONSTANT Fault
VARIABLES kind, intent, record, task, snapshot, writes, completion, exact,
          clock, unapproved, problem, result

Kinds == {"record", "create", "change", "complete", "completed"}
HasTask == kind # "record"
HasRecord == kind \notin {"create", "change"}
Slots == CASE kind = "record" -> 0
           [] kind = "completed" -> 2
           [] OTHER -> 1

Init ==
    /\ kind \in Kinds
    /\ intent = "missing"
    /\ record = IF HasRecord THEN "absent" ELSE "skipped"
    /\ task = "idle"
    /\ snapshot = "missing"
    /\ writes = 0
    /\ completion = IF kind = "completed" THEN "original" ELSE "open"
    /\ exact = FALSE
    /\ clock = 0
    /\ unapproved = FALSE
    /\ problem = "none"
    /\ result = "none"

Prepare ==
    /\ intent = "missing"
    /\ intent' = "selected"
    /\ UNCHANGED <<kind, record, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem, result>>

RejectChangedIntent ==
    /\ intent = "selected"
    /\ result' = "refused"
    /\ intent' = IF Fault = "replace-intent" THEN "different" ELSE intent
    /\ UNCHANGED <<kind, record, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

PublishRecord ==
    /\ intent = "selected"
    /\ record = "absent"
    /\ problem = "none"
    /\ record' = "on-disk"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

ReadRecord ==
    /\ record = "on-disk"
    /\ problem = "none"
    /\ record' = "recorded"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

BindTask ==
    /\ intent = "selected"
    /\ HasTask
    /\ kind # "change"
    /\ task = "idle"
    /\ record \in {"recorded", "skipped"}
    /\ problem = "none"
    /\ task' = "bound"
    /\ snapshot' = "original"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, record, writes, completion, exact,
                   clock, unapproved, problem>>

RejectChangedSnapshot ==
    /\ task = "bound"
    /\ problem = "snapshot"
    /\ snapshot' = IF Fault = "replace-snapshot" THEN "different" ELSE snapshot
    /\ result' = "refused"
    /\ UNCHANGED <<kind, intent, record, task, writes, completion, exact,
                   clock, unapproved, problem>>

ArmTask ==
    /\ kind \in {"create", "complete"}
    /\ task = "bound"
    /\ problem = "none"
    /\ task' = "armed"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, record, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

InterruptBeforeSend ==
    /\ task = "armed"
    /\ problem = "none"
    /\ task' = IF kind = "create" THEN "unknown" ELSE "known"
    /\ result' = "pending"
    /\ UNCHANGED <<kind, intent, record, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

SendTask ==
    /\ kind \in {"create", "complete"}
    /\ task = "armed" \/ (Fault = "resend" /\ task = "unknown" /\ writes = 1)
    /\ problem = "none"
    /\ task' \in (IF kind = "create" THEN {"known", "unknown"} ELSE {"known"})
    /\ writes' = writes + 1
    /\ completion' = IF kind = "complete" THEN "new" ELSE completion
    /\ result' = IF task' = "unknown" THEN "pending" ELSE "none"
    /\ UNCHANGED <<kind, intent, record, snapshot, exact, clock, unapproved, problem>>

VerifyTask ==
    /\ \/ task = "known"
       \/ task = "bound" /\ kind = "completed"
       \/ task = "idle" /\ kind = "change" /\ intent = "selected"
    /\ kind # "complete" \/ completion = "new"
    /\ problem = "none" \/ (Fault = "wrong-readback" /\ problem = "task")
    /\ task' = "verified"
    /\ exact' = (problem = "none")
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, record, snapshot, writes, completion, clock, unapproved, problem>>

ReadUnknownCreate(confirmed) ==
    /\ task = "unknown"
    /\ problem = "none"
    /\ IF writes = 1 /\ (confirmed \/ Fault = "accept-unconfirmed-create")
          THEN /\ task' = "verified"
               /\ exact' = confirmed
               /\ result' = "none"
          ELSE /\ UNCHANGED <<task, exact>>
               /\ result' = "pending"
    /\ UNCHANGED <<kind, intent, record, snapshot, writes, completion,
                   clock, unapproved, problem>>

ReconcileUnknownCreate == ReadUnknownCreate(TRUE)
RefuseUnconfirmedCreate == ReadUnknownCreate(FALSE)

Settle ==
    /\ intent = "selected"
    /\ IF HasTask THEN task = "verified" ELSE task = "idle" /\ record = "recorded"
    /\ problem = "none" \/ (Fault = "wrong-readback" /\ problem = "task")
    /\ task' = "settled"
    /\ result' = IF Slots = 0 \/ Fault = "date-only" THEN "applied" ELSE "pending"
    /\ UNCHANGED <<kind, intent, record, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

PrepareClock(approval) ==
    /\ task = "settled"
    /\ clock < 2 * Slots
    /\ clock % 2 = 0
    /\ problem = "none" \/ (problem = "manual" /\
                                (approval \/ Fault = "overwrite-manual"))
    /\ clock' = clock + 1
    /\ unapproved' = (unapproved \/ (problem = "manual" /\ ~approval))
    /\ result' = "pending"
    /\ problem' = "none"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact>>

PrepareObservedClock == PrepareClock(FALSE)
PrepareApprovedClock == problem = "manual" /\ PrepareClock(TRUE)

WitnessClock ==
    /\ task = "settled"
    /\ clock < 2 * Slots
    /\ clock % 2 = 1
    /\ problem = "none"
    /\ clock' = clock + 1
    /\ result' = IF clock' = 2 * Slots THEN "applied" ELSE "pending"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   unapproved, problem>>

Drift ==
    /\ intent = "selected"
    /\ problem = "none"
    /\ \/ /\ record \in {"absent", "on-disk", "recorded"}
          /\ problem' = "record"
       \/ /\ task = "bound"
          /\ problem' \in {"authority", "snapshot"}
       \/ /\ task = "known" \/ (task = "bound" /\ kind = "completed")
          /\ problem' = "task"
       \/ /\ task = "settled"
          /\ clock < 2 * Slots
          /\ problem' = IF clock % 2 = 0 THEN "manual" ELSE "clock"
       \/ /\ task = "settled"
          /\ HasTask
          /\ clock = 2 * Slots
          /\ problem' = "version"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   clock, unapproved>>

Refuse ==
    /\ LET unresolved == kind = "complete" /\ task = "known" /\ completion = "open"
       IN /\ problem # "none" \/ unresolved
          /\ result' = IF unresolved \/ problem = "task" THEN "pending" ELSE "refused"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

ReopenNative ==
    /\ problem = "version"
    /\ problem' \in {"none", "manual"}
    /\ clock' = IF problem' = "manual" THEN clock - 2 ELSE clock - 1
    /\ result' = "pending"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   unapproved>>

Reconcile ==
    /\ problem \notin {"none", "version"}
    /\ problem' = "none"
    /\ result' = "none"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   clock, unapproved>>

Reread ==
    /\ intent = "selected"
    /\ task = "settled"
    /\ problem = "none" \/ (Fault = "stale-witness" /\ problem = "version")
    /\ result' = IF clock = 2 * Slots THEN "applied" ELSE "pending"
    /\ UNCHANGED <<kind, intent, record, task, snapshot, writes, completion, exact,
                   clock, unapproved, problem>>

Next == Prepare \/ RejectChangedIntent \/ PublishRecord \/ ReadRecord \/ BindTask
        \/ RejectChangedSnapshot \/ ArmTask \/ InterruptBeforeSend \/ SendTask
        \/ VerifyTask \/ ReconcileUnknownCreate \/ RefuseUnconfirmedCreate
        \/ Settle \/ PrepareObservedClock \/ PrepareApprovedClock
        \/ WitnessClock \/ Drift \/ Refuse \/ ReopenNative \/ Reconcile \/ Reread

BoundIntentPreserved == intent # "different"
BoundSnapshotPreserved == snapshot # "different"
RecordPrecedesTask == HasRecord /\ task # "idle" => record = "recorded"
AtMostOneProviderSend == writes <= 1
CompletionPreserved ==
    /\ kind = "completed" => completion = "original" /\ writes = 0
    /\ kind = "change" => completion = "open" /\ writes = 0
    /\ kind = "complete" /\ task = "settled" => completion = "new"
SettledTaskHasExactReadback == HasTask /\ task = "settled" => exact
ManualPlacementProtected == ~unapproved
AppliedRequiresNativeClock ==
    result = "applied" => task = "settled" /\ clock = 2 * Slots /\ problem = "none"

=============================================================================
