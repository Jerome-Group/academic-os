---- MODULE WeeklyPublicationRecovery ----
EXTENDS Naturals
CONSTANT RetryUnknown
VARIABLES phase, sends, evidence
state == <<phase, sends, evidence>>

Init ==
  /\ phase = "Prepare"
  /\ sends = 0
  /\ evidence = "None"

KeepIntent ==
  /\ phase = "Prepare"
  /\ phase' = "Intent"
  /\ UNCHANGED <<sends, evidence>>

SendOnce ==
  /\ phase = "Intent"
  /\ phase' = "Pending"
  /\ sends' = sends + 1
  /\ UNCHANGED evidence

Observe ==
  /\ phase = "Pending"
  /\ evidence' \in {"None", "Foreign", "Exact"}
  /\ UNCHANGED <<phase, sends>>

Verify ==
  /\ phase = "Pending"
  /\ evidence = "Exact"
  /\ phase' = "Verified"
  /\ UNCHANGED <<sends, evidence>>

RetainReceipt ==
  /\ phase = "Verified"
  /\ phase' = "Settled"
  /\ UNCHANGED <<sends, evidence>>

ResendAfterNoMatch ==
  /\ RetryUnknown
  /\ phase = "Pending"
  /\ evidence # "Exact"
  /\ sends = 1
  /\ sends' = sends + 1
  /\ UNCHANGED <<phase, evidence>>

Done == phase = "Settled" /\ UNCHANGED state
Next == KeepIntent \/ SendOnce \/ Observe \/ Verify \/ RetainReceipt \/ ResendAfterNoMatch \/ Done

OneSendPerIntent == sends <= 1
SendRequiresIntent == sends = 0 \/ phase \in {"Pending", "Verified", "Settled"}
ReceiptRequiresExactReadback == phase # "Settled" \/ (evidence = "Exact" /\ sends = 1)
====
