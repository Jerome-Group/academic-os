---------------------------- MODULE EvaluationCustody ----------------------------
CONSTANTS BypassReleaseRecheck, BypassSelectorRecheck, BypassFileIdentity
VARIABLES live, first, last, phase, status, privateFile

vars == <<live, first, last, phase, status, privateFile>>
Identities == {0, 1}
Empty == [release |-> 2, selector |-> 2]

Init ==
  /\ live = [release |-> 0, selector |-> 0]
  /\ first = Empty
  /\ last = Empty
  /\ phase = "open"
  /\ status = "pending"
  /\ privateFile \in BOOLEAN

ReadRelease ==
  /\ phase = "open"
  /\ first' = [first EXCEPT !.release = live.release]
  /\ phase' = "validate-evidence"
  /\ UNCHANGED <<live, last, status, privateFile>>

ValidateEvidence ==
  /\ phase = "validate-evidence"
  /\ first' = [first EXCEPT !.selector = live.selector]
  /\ phase' = "recheck-release"
  /\ UNCHANGED <<live, last, status, privateFile>>

RecheckRelease ==
  /\ phase = "recheck-release"
  /\ last' = [last EXCEPT !.release = live.release]
  /\ phase' = "recheck-selector"
  /\ UNCHANGED <<live, first, status, privateFile>>

RecheckSelector ==
  /\ phase = "recheck-selector"
  /\ last' = [last EXCEPT !.selector = live.selector]
  /\ phase' = "report"
  /\ UNCHANGED <<live, first, status, privateFile>>

Report ==
  /\ phase = "report"
  /\ phase' = "closed"
  /\ status' =
    IF /\ first.release = first.selector
       /\ (BypassReleaseRecheck \/ first.release = last.release)
       /\ (BypassSelectorRecheck \/ first.selector = last.selector)
       /\ (BypassFileIdentity \/ privateFile)
    THEN "accepted"
    ELSE "refused"
  /\ UNCHANGED <<live, first, last, privateFile>>

ReplaceRelease ==
  /\ phase # "closed"
  /\ \E identity \in Identities \ {live.release}:
      live' = [live EXCEPT !.release = identity]
  /\ UNCHANGED <<first, last, phase, status, privateFile>>

ReplaceSelector ==
  /\ phase # "closed"
  /\ \E identity \in Identities \ {live.selector}:
      live' = [live EXCEPT !.selector = identity]
  /\ UNCHANGED <<first, last, phase, status, privateFile>>

Done == /\ phase = "closed"
        /\ UNCHANGED vars

Next ==
  \/ ReadRelease \/ ValidateEvidence \/ RecheckRelease \/ RecheckSelector \/ Report
  \/ ReplaceRelease \/ ReplaceSelector
  \/ Done

Spec == Init /\ [][Next]_vars

AcceptedQualifiedSnapshot ==
  status = "accepted" => /\ first.release = first.selector
                         /\ first = last

AcceptedPrivateFile == status = "accepted" => privateFile
=============================================================================
