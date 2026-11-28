----------------------------- MODULE PromptDelivery -----------------------------
CONSTANT RepeatAssignment
VARIABLES phase, attempt, copies
vars == <<phase, attempt, copies>>

Init == /\ phase = "Start" /\ attempt = "initial" /\ copies = 0
ChooseAttempt ==
  /\ phase = "Start"
  /\ attempt' \in {"initial", "correction"}
  /\ phase' = "Prepared"
  /\ UNCHANGED copies
Dispatch ==
  /\ phase = "Prepared"
  /\ phase' = "Dispatched"
  /\ copies' = IF RepeatAssignment THEN 2 ELSE 1
  /\ UNCHANGED attempt
Done == phase = "Dispatched" /\ UNCHANGED vars
Next == ChooseAttempt \/ Dispatch \/ Done
AssignmentExactlyOnce == phase # "Dispatched" \/ copies = 1
=============================================================================
