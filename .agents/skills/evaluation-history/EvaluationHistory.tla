------------------------------ MODULE EvaluationHistory ------------------------------
CONSTANTS Profiles, PublishInterrupted
VARIABLES phase, profile, staged, published, complete, retained, pin

vars == <<phase, profile, staged, published, complete, retained, pin>>
None == "none"
NoPin == <<None, None>>
EligibleRevisions == {"original", "edited"}
Revisions == EligibleRevisions \cup {"unusable"}
Idle == {"idle", "rejected", "published"}

Init ==
  /\ phase = "idle"
  /\ profile = None
  /\ staged = None
  /\ published = [p \in Profiles |-> None]
  /\ complete = published
  /\ retained = {}
  /\ pin = NoPin

BeginRefresh ==
  /\ phase \in Idle
  /\ phase' = "receiving"
  /\ profile' \in Profiles
  /\ staged' \in Revisions
  /\ UNCHANGED <<published, complete, retained, pin>>

ValidateEnd ==
  /\ phase = "receiving"
  /\ phase' = "verified"
  /\ UNCHANGED <<profile, staged, published, complete, retained, pin>>

RejectRefresh ==
  /\ phase \in {"receiving", "verified"}
  /\ phase' = "rejected"
  /\ profile' = None
  /\ staged' = None
  /\ published' =
       IF PublishInterrupted /\ phase = "receiving" /\ published[profile] # None
       THEN [published EXCEPT ![profile] = "incomplete-stream"]
       ELSE published
  /\ UNCHANGED <<complete, retained, pin>>

CommitProfile ==
  /\ phase = "verified"
  /\ phase' = "published"
  /\ profile' = None
  /\ staged' = None
  /\ published' = [published EXCEPT ![profile] = staged]
  /\ complete' = [complete EXCEPT ![profile] = staged]
  /\ retained' = retained \cup {<<profile, staged>>}
  /\ UNCHANGED pin

CurrentEvidence ==
  {reference \in retained :
    /\ reference[2] \in EligibleRevisions
    /\ published[reference[1]] = reference[2]}

PinRevision ==
  /\ phase \in Idle
  /\ pin = NoPin
  /\ pin' \in CurrentEvidence
  /\ UNCHANGED <<phase, profile, staged, published, complete, retained>>

Next == BeginRefresh \/ ValidateEnd \/ RejectRefresh \/ CommitProfile \/ PinRevision

OnlyCompleteProfilesPublish == published = complete

NewPin == pin = NoPin /\ pin' # NoPin

NewPinsUseCompleteEvidence ==
  [][NewPin => (pin'[2] \in EligibleRevisions /\ complete[pin'[1]] = pin'[2])]_vars

PinsWaitForWriter == [][NewPin => phase \in Idle]_vars

PinnedRevisionRemainsRetained == pin = NoPin \/ pin \in retained
PinDoesNotMove == [][pin = NoPin \/ pin' = pin]_vars
=====================================================================================
