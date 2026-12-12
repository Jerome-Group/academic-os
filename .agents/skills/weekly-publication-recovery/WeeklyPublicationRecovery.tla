---- MODULE WeeklyPublicationRecovery ----
EXTENDS Naturals
CONSTANTS RetryUnknown, SkipDirectReadback
VARIABLES phase, sends, evidence, readback
state == <<phase, sends, evidence, readback>>

Init ==
  /\ phase = "Prepare"
  /\ sends = 0
  /\ evidence = "None"
  /\ readback = "NotRead"

KeepIntent ==
  /\ phase = "Prepare"
  /\ phase' = "Intent"
  /\ UNCHANGED <<sends, evidence, readback>>

SendOnce ==
  /\ phase = "Intent"
  /\ phase' = "Pending"
  /\ sends' = sends + 1
  /\ UNCHANGED <<evidence, readback>>

Observe ==
  /\ phase = "Pending"
  /\ evidence' \in {"None", "Foreign", "Exact"}
  /\ readback' = "NotRead"
  /\ UNCHANGED <<phase, sends>>

Verify ==
  /\ phase = "Pending"
  /\ evidence = "Exact"
  /\ readback = "NotRead"
  /\ readback' \in {"Unavailable", "Changed", "Exact"}
  /\ phase' = IF readback' = "Exact" THEN "Verified" ELSE "Pending"
  /\ UNCHANGED <<sends, evidence>>

UseEnumerationAsReadback ==
  /\ SkipDirectReadback
  /\ phase = "Pending"
  /\ evidence = "Exact"
  /\ readback = "NotRead"
  /\ phase' = "Verified"
  /\ UNCHANGED <<sends, evidence, readback>>

RetainReceipt ==
  /\ phase = "Verified"
  /\ phase' = "Settled"
  /\ UNCHANGED <<sends, evidence, readback>>

ResendAfterNoMatch ==
  /\ RetryUnknown
  /\ phase = "Pending"
  /\ evidence # "Exact"
  /\ sends = 1
  /\ sends' = sends + 1
  /\ UNCHANGED <<phase, evidence, readback>>

Done == phase = "Settled" /\ UNCHANGED state
Next == KeepIntent \/ SendOnce \/ Observe \/ Verify \/ UseEnumerationAsReadback
        \/ RetainReceipt \/ ResendAfterNoMatch \/ Done

OneSendPerIntent == sends <= 1
SendRequiresIntent == sends = 0 \/ phase \in {"Pending", "Verified", "Settled"}
ReceiptRequiresExactReadback == phase # "Settled" \/ (evidence = "Exact" /\ readback = "Exact" /\ sends = 1)
====
