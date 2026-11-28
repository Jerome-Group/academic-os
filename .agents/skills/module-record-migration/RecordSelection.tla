----------------------------- MODULE RecordSelection -----------------------------
CONSTANT IgnoreSelectorChange
VARIABLES phase, authority, bytes, sameSelector
vars == <<phase, authority, bytes, sameSelector>>
Init ==
  /\ phase = "Start"
  /\ authority = "legacy"
  /\ bytes = "unchecked"
  /\ sameSelector = TRUE

Observe ==
  /\ phase = "Start"
  /\ authority' \in {"legacy", "canonical", "selected", "unreadable", "contested"}
  /\ phase' = "Observed"
  /\ UNCHANGED <<bytes, sameSelector>>

ConcludeUnselected ==
  /\ phase = "Observed"
  /\ authority \in {"legacy", "canonical"}
  /\ phase' = "Unselected"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

RefuseInvalid ==
  /\ phase = "Observed"
  /\ authority \in {"unreadable", "contested"}
  /\ phase' = "Refused"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

ReadSelected ==
  /\ phase = "Observed"
  /\ authority = "selected"
  /\ bytes' \in {"exact", "invalid"}
  /\ phase' = "BytesRead"
  /\ UNCHANGED <<authority, sameSelector>>

ConfirmSelector ==
  /\ phase = "BytesRead"
  /\ sameSelector' \in BOOLEAN
  /\ phase' = "Confirmed"
  /\ UNCHANGED <<authority, bytes>>

Return ==
  /\ phase = "Confirmed"
  /\ phase' = IF bytes = "exact" /\ (sameSelector \/ IgnoreSelectorChange)
              THEN "Accepted" ELSE "Refused"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

Done == phase \in {"Unselected", "Accepted", "Refused"} /\ UNCHANGED vars
Next == Observe \/ ConcludeUnselected \/ RefuseInvalid \/ ReadSelected \/ ConfirmSelector \/ Return \/ Done

SelectedBytesMustMatch == phase # "Accepted" \/ (authority = "selected" /\ bytes = "exact")
SelectorMustStayCurrent == phase # "Accepted" \/ sameSelector
UndamagedFallbackOnly == phase # "Unselected" \/ authority \in {"legacy", "canonical"}
=============================================================================
