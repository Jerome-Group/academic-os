-------------------------- MODULE DiscoveryWorkflow --------------------------
EXTENDS Naturals, Sequences

CONSTANTS IgnoreEarlierFailure, AllowExpiredStart

Stages == <<"core", "controls-publication">>
Outcomes == {"passed", "failed", "timed-out", "unavailable"}

VARIABLES phase, checks, outcome, remaining
vars == <<phase, checks, outcome, remaining>>

Init ==
  /\ phase = "Ready"
  /\ checks = <<>>
  /\ outcome = "pending"
  /\ remaining \in {0, 2}

StartStage ==
  /\ phase = "Ready"
  /\ Len(checks) < Len(Stages)
  /\ (remaining > 0 \/ AllowExpiredStart)
  /\ phase' = "Running"
  /\ UNCHANGED <<checks, outcome, remaining>>

ObserveClose ==
  /\ phase = "Running"
  /\ \E result \in Outcomes:
       checks' = Append(checks, result)
  /\ \E elapsed \in 0..remaining:
       remaining' = remaining - elapsed
  /\ phase' = "Ready"
  /\ UNCHANGED outcome

RecordBudgetTimeout ==
  /\ phase = "Ready"
  /\ Len(checks) < Len(Stages)
  /\ remaining = 0
  /\ checks' = Append(checks, "timed-out")
  /\ UNCHANGED <<phase, outcome, remaining>>

AllPassed == \A i \in DOMAIN checks: checks[i] = "passed"

Report ==
  /\ phase = "Ready"
  /\ Len(checks) = Len(Stages)
  /\ phase' = "Reported"
  /\ outcome' =
       IF (IF IgnoreEarlierFailure THEN checks[Len(Stages)] = "passed"
           ELSE AllPassed)
       THEN "passed" ELSE "failed"
  /\ UNCHANGED <<checks, remaining>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == StartStage \/ ObserveClose \/ RecordBudgetTimeout \/ Report \/ Done

BudgetAdmission == phase # "Running" \/ remaining > 0

ReliableReport ==
  phase # "Reported" \/
    (Len(checks) = Len(Stages) /\ (outcome = "passed") = AllPassed)

=============================================================================
