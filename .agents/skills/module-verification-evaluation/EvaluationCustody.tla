---------------------------- MODULE EvaluationCustody ----------------------------
CONSTANTS BypassReleaseRecheck, BypassSelectorRecheck
VARIABLES live, first, last, phase, status

vars == <<live, first, last, phase, status>>
Identities == {0, 1}
Empty == [release |-> 2, selector |-> 2]

Init ==
  /\ live = [release |-> 0, selector |-> 0]
  /\ first = Empty
  /\ last = Empty
  /\ phase = "open"
  /\ status = "pending"

ReadRelease ==
  /\ phase = "open"
  /\ first' = [first EXCEPT !.release = live.release]
  /\ phase' = "validate-evidence"
  /\ UNCHANGED <<live, last, status>>

ValidateEvidence ==
  /\ phase = "validate-evidence"
  /\ first' = [first EXCEPT !.selector = live.selector]
  /\ phase' = "recheck-release"
  /\ UNCHANGED <<live, last, status>>

RecheckRelease ==
  /\ phase = "recheck-release"
  /\ last' = [last EXCEPT !.release = live.release]
  /\ phase' = "recheck-selector"
  /\ UNCHANGED <<live, first, status>>

RecheckSelector ==
  /\ phase = "recheck-selector"
  /\ last' = [last EXCEPT !.selector = live.selector]
  /\ phase' = "report"
  /\ UNCHANGED <<live, first, status>>

Report ==
  /\ phase = "report"
  /\ phase' = "closed"
  /\ status' =
    IF /\ first.release = first.selector
       /\ (BypassReleaseRecheck \/ first.release = last.release)
       /\ (BypassSelectorRecheck \/ first.selector = last.selector)
    THEN "accepted"
    ELSE "refused"
  /\ UNCHANGED <<live, first, last>>

ReplaceRelease ==
  /\ phase # "closed"
  /\ \E identity \in Identities \ {live.release}:
      live' = [live EXCEPT !.release = identity]
  /\ UNCHANGED <<first, last, phase, status>>

ReplaceSelector ==
  /\ phase # "closed"
  /\ \E identity \in Identities \ {live.selector}:
      live' = [live EXCEPT !.selector = identity]
  /\ UNCHANGED <<first, last, phase, status>>

Next ==
  \/ ReadRelease \/ ValidateEvidence \/ RecheckRelease \/ RecheckSelector \/ Report
  \/ ReplaceRelease \/ ReplaceSelector
  \/ (phase = "closed" /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

AcceptedQualifiedSnapshot ==
  status = "accepted" => /\ first.release = first.selector
                         /\ first = last
=============================================================================
