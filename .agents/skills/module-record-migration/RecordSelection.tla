----------------------------- MODULE RecordSelection -----------------------------
CONSTANTS IgnoreSelectorChange, IgnoreConfiguredTerm, IgnoreCanonicalGuard
VARIABLES phase, authority, bytes, sameSelector
vars == <<phase, authority, bytes, sameSelector>>
Init ==
  /\ phase = "Start"
  /\ authority = "legacy"
  /\ bytes = "unchecked"
  /\ sameSelector = TRUE

Observe ==
  /\ phase = "Start"
  /\ authority' \in {"legacy", "canonical", "selected", "wrong-term", "unreadable", "contested"}
  /\ phase' = "Observed"
  /\ UNCHANGED <<bytes, sameSelector>>

ConcludeUnselected ==
  /\ phase = "Observed"
  /\ authority \in {"legacy", "canonical"}
  /\ phase' = "Unselected"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

RefuseInvalid ==
  /\ phase = "Observed"
  /\ (authority \in {"unreadable", "contested"}
      \/ (authority = "wrong-term" /\ ~IgnoreConfiguredTerm))
  /\ phase' = "Refused"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

ReadSelected ==
  /\ phase = "Observed"
  /\ (authority = "selected"
      \/ (authority = "wrong-term" /\ IgnoreConfiguredTerm))
  /\ bytes' \in {"exact", "invalid"}
  /\ phase' = "BytesRead"
  /\ UNCHANGED <<authority, sameSelector>>

ReadCanonical ==
  /\ phase = "Observed"
  /\ authority = "canonical"
  /\ bytes' \in {"exact", "different-head", "missing-head", "changed-generated-member"}
  /\ phase' = "BytesRead"
  /\ UNCHANGED <<authority, sameSelector>>

ReadMiddleOnlyHead ==
  /\ phase = "Observed"
  /\ authority \in {"legacy", "selected"}
  /\ bytes' = "middle-only-head"
  /\ phase' = "BytesRead"
  /\ UNCHANGED <<authority, sameSelector>>

ConfirmSelector ==
  /\ phase = "BytesRead"
  /\ sameSelector' \in BOOLEAN
  /\ phase' = "Confirmed"
  /\ UNCHANGED <<authority, bytes>>

Return ==
  /\ phase = "Confirmed"
  /\ phase' = IF authority = "canonical" \/ bytes = "middle-only-head"
              THEN IF (bytes = "exact" /\ sameSelector) \/ IgnoreCanonicalGuard
                   THEN "CanonicalReturned" ELSE "Refused"
              ELSE IF bytes = "exact" /\ (sameSelector \/ IgnoreSelectorChange)
                   THEN "Accepted" ELSE "Refused"
  /\ UNCHANGED <<authority, bytes, sameSelector>>

Done == phase \in {"Unselected", "Accepted", "CanonicalReturned", "Refused"} /\ UNCHANGED vars
Next == Observe \/ ConcludeUnselected \/ RefuseInvalid \/ ReadSelected \/ ReadCanonical \/ ReadMiddleOnlyHead \/ ConfirmSelector \/ Return \/ Done

SelectedBytesMustMatch == phase # "Accepted" \/ (authority \in {"selected", "wrong-term"} /\ bytes = "exact")
SelectorMustStayCurrent == phase # "Accepted" \/ sameSelector
UndamagedFallbackOnly == phase # "Unselected" \/ authority \in {"legacy", "canonical"}
ConfiguredTermMustMatch == phase # "Accepted" \/ authority # "wrong-term"
CanonicalHeadMustStayCurrent == phase # "CanonicalReturned" \/ (bytes = "exact" /\ sameSelector)
=============================================================================
