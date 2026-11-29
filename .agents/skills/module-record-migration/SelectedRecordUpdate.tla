----------------------------- MODULE SelectedRecordUpdate -----------------------------
CONSTANT IgnoreChangedSelector, SelectBeforeCandidate, DropHistory
VARIABLES phase, current, candidate, valid, history, owner, intent, retained, selected, verified
vars == <<phase, current, candidate, valid, history, owner, intent, retained, selected, verified>>
Init == /\ phase = "Requested" /\ current = TRUE /\ candidate = TRUE
        /\ valid = TRUE /\ history = TRUE /\ owner = FALSE /\ intent = FALSE
        /\ retained = FALSE /\ selected = FALSE /\ verified = FALSE
Own == /\ phase = "Requested" /\ phase' = "Owned" /\ owner' = TRUE
       /\ UNCHANGED <<current, candidate, valid, history, intent, retained, selected, verified>>
Change == /\ phase \in {"Owned", "Validated", "Retained"} /\ current
          /\ current' = FALSE
          /\ UNCHANGED <<phase, candidate, valid, history, owner, intent, retained, selected, verified>>
Invalid == /\ phase = "Owned" /\ valid /\ valid' = FALSE
           /\ UNCHANGED <<phase, current, candidate, history, owner, intent, retained, selected, verified>>
DigestChanged == /\ phase = "Owned" /\ candidate /\ candidate' = FALSE
                 /\ UNCHANGED <<phase, current, valid, history, owner, intent, retained, selected, verified>>
LoseHistory == /\ phase = "Owned" /\ history /\ history' = FALSE
               /\ UNCHANGED <<phase, current, candidate, valid, owner, intent, retained, selected, verified>>
Refuse == /\ phase \in {"Owned", "Validated", "Retained"} /\ (~current \/ ~candidate \/ ~valid \/ ~history)
          /\ phase' = "Refused"
          /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, selected, verified>>
Validate == /\ phase = "Owned" /\ (current \/ IgnoreChangedSelector) /\ candidate /\ valid /\ (history \/ DropHistory)
            /\ phase' = "Validated"
            /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, selected, verified>>
Retain == /\ phase = "Validated" /\ phase' = "Retained" /\ intent' = TRUE /\ retained' = TRUE
          /\ UNCHANGED <<current, candidate, valid, history, owner, selected, verified>>
Interrupt == /\ phase = "Retained" /\ phase' = "Interrupted"
             /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, selected, verified>>
Resume == /\ phase = "Interrupted" /\ phase' = "Owned"
          /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, selected, verified>>
Select == /\ (phase = "Retained" \/ (SelectBeforeCandidate /\ phase = "Validated"))
          /\ (current \/ IgnoreChangedSelector)
          /\ phase' = "Selected" /\ selected' = TRUE
          /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, verified>>
Reread == /\ phase = "Selected" /\ phase' = "Verified" /\ verified' = TRUE
          /\ UNCHANGED <<current, candidate, valid, history, owner, intent, retained, selected>>
Done == /\ phase \in {"Verified", "Refused"} /\ UNCHANGED vars
Next == Own \/ Change \/ Invalid \/ DigestChanged \/ LoseHistory \/ Refuse \/ Validate \/ Retain \/ Interrupt \/ Resume \/ Select \/ Reread \/ Done
SelectionBound == ~selected \/ (owner /\ current /\ candidate /\ valid /\ history)
SelectionRetained == ~selected \/ (intent /\ retained)
ReceiptRequiresReadback == ~verified \/ selected
=============================================================================
