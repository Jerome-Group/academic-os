----------------------------- MODULE TextbookStage -----------------------------
CONSTANT IgnoreSourceFence, SkipCandidate

VARIABLES phase, source, scope, artifacts, conflict, sourceAtReceipt
vars == <<phase, source, scope, artifacts, conflict, sourceAtReceipt>>
Payload == {"intent", "original", "candidate"}

Init ==
  /\ phase = "Start"
  /\ source = "expected"
  /\ scope = "private"
  /\ artifacts = {}
  /\ conflict = FALSE
  /\ sourceAtReceipt = "unobserved"

Observe ==
  /\ phase = "Start"
  /\ source' \in {"expected", "stale", "competing"}
  /\ scope' \in {"private", "protected"}
  /\ conflict' \in BOOLEAN
  /\ phase' = "Observe"
  /\ UNCHANGED <<artifacts, sourceAtReceipt>>

Admit ==
  /\ phase \in {"Observe", "Interrupted"}
  /\ source = "expected"
  /\ scope = "private"
  /\ ~conflict
  /\ phase' = "Own"
  /\ UNCHANGED <<source, scope, artifacts, conflict, sourceAtReceipt>>

RefuseAdmission ==
  /\ phase \in {"Observe", "Interrupted"}
  /\ (source # "expected" \/ scope # "private" \/ conflict)
  /\ phase' = "Refused"
  /\ UNCHANGED <<source, scope, artifacts, conflict, sourceAtReceipt>>

WriteIntent ==
  /\ phase = "Own"
  /\ artifacts = {}
  /\ artifacts' = {"intent"}
  /\ UNCHANGED <<phase, source, scope, conflict, sourceAtReceipt>>

WriteOriginal ==
  /\ phase = "Own"
  /\ artifacts = {"intent"}
  /\ artifacts' = {"intent", "original"}
  /\ UNCHANGED <<phase, source, scope, conflict, sourceAtReceipt>>

WriteCandidate ==
  /\ phase = "Own"
  /\ artifacts = {"intent", "original"}
  /\ artifacts' = Payload
  /\ UNCHANGED <<phase, source, scope, conflict, sourceAtReceipt>>

SourceChange ==
  /\ phase \in {"Own", "Interrupted"}
  /\ source = "expected"
  /\ source' \in {"stale", "competing"}
  /\ UNCHANGED <<phase, scope, artifacts, conflict, sourceAtReceipt>>

Interrupt ==
  /\ phase = "Own"
  /\ phase' = "Interrupted"
  /\ UNCHANGED <<source, scope, artifacts, conflict, sourceAtReceipt>>

WriteReceipt ==
  /\ phase = "Own"
  /\ (artifacts = Payload \/ (SkipCandidate /\ artifacts = {"intent", "original"}))
  /\ (source = "expected" \/ IgnoreSourceFence)
  /\ artifacts' = artifacts \cup {"receipt"}
  /\ sourceAtReceipt' = source
  /\ phase' = "Staged"
  /\ UNCHANGED <<source, scope, conflict>>

RefuseStale ==
  /\ phase = "Own"
  /\ source # "expected"
  /\ phase' = "Refused"
  /\ UNCHANGED <<source, scope, artifacts, conflict, sourceAtReceipt>>

Done == phase \in {"Staged", "Refused"} /\ UNCHANGED vars

Next == Observe \/ Admit \/ RefuseAdmission \/ WriteIntent \/ WriteOriginal
     \/ WriteCandidate \/ SourceChange \/ Interrupt \/ WriteReceipt
     \/ RefuseStale \/ Done

ReceiptBindsCurrentSource ==
  "receipt" \notin artifacts \/ sourceAtReceipt = "expected"

ReceiptHasEveryArtifact ==
  "receipt" \notin artifacts \/ Payload \subseteq artifacts

ArtifactsArePrivate ==
  artifacts = {} \/ scope = "private"

ConflictRefusesBeforeWrites ==
  ~conflict \/ artifacts = {}

=============================================================================
