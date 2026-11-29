----------------------------- MODULE TaskRegisterSelection -----------------------------
CONSTANT IgnoreChangedSelector, SelectBeforeCandidate

VARIABLES phase, changed, capturedCurrent, staged, interrupted, selected
vars == <<phase, changed, capturedCurrent, staged, interrupted, selected>>

Init ==
  /\ phase = "Confirmed"
  /\ changed = FALSE
  /\ capturedCurrent = TRUE
  /\ staged = FALSE
  /\ interrupted = FALSE
  /\ selected = FALSE

Read == /\ phase = "Confirmed" /\ phase' = "Observing"
        /\ capturedCurrent' = TRUE
        /\ UNCHANGED <<changed, staged, interrupted, selected>>

Compete == /\ phase = "Observing" /\ ~changed /\ ~staged
           /\ changed' = TRUE /\ capturedCurrent' = FALSE
           /\ UNCHANGED <<phase, staged, interrupted, selected>>

Refuse == /\ phase = "Observing" /\ ~capturedCurrent
          /\ phase' = "Stale"
          /\ UNCHANGED <<changed, capturedCurrent, staged, interrupted, selected>>

Prepare == /\ phase = "Observing" /\ (capturedCurrent \/ IgnoreChangedSelector)
           /\ phase' = "WritingTemporary"
           /\ UNCHANGED <<changed, capturedCurrent, staged, interrupted, selected>>

Stage == /\ phase = "WritingTemporary"
         /\ phase' = "IntentAndCandidate" /\ staged' = TRUE
         /\ UNCHANGED <<changed, capturedCurrent, interrupted, selected>>

Interrupt == /\ phase \in {"WritingTemporary", "IntentAndCandidate"} /\ ~interrupted
             /\ phase' = "Interrupted" /\ interrupted' = TRUE
             /\ UNCHANGED <<changed, capturedCurrent, staged, selected>>

Resume == /\ phase \in {"Stale", "Interrupted"} /\ phase' = "Observing"
          /\ capturedCurrent' = TRUE
          /\ UNCHANGED <<changed, staged, interrupted, selected>>

Select == /\ phase = "IntentAndCandidate" \/
             (SelectBeforeCandidate /\ phase = "Observing" /\ capturedCurrent)
          /\ phase' = "Selected" /\ selected' = TRUE
          /\ UNCHANGED <<changed, capturedCurrent, staged, interrupted>>

ReadBack == /\ phase = "Selected" /\ phase' = "Fresh"
            /\ UNCHANGED <<changed, capturedCurrent, staged, interrupted, selected>>

Done == phase = "Fresh" /\ UNCHANGED vars
Next == Read \/ Compete \/ Refuse \/ Prepare \/ Stage \/ Interrupt \/ Resume \/ Select \/ ReadBack \/ Done
SelectionRequiresCapturedAuthority == ~selected \/ capturedCurrent
SelectionRequiresDurableCandidate == ~selected \/ staged
=============================================================================
