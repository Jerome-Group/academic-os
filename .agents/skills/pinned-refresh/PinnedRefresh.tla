----------------------------- MODULE PinnedRefresh -----------------------------
CONSTANT IgnoreScope, SkipBackup, LoseCapture

VARIABLES phase, changed, backedUp, paths, retained
vars == <<phase, changed, backedUp, paths, retained>>

Init ==
  /\ phase = "Start"
  /\ changed = FALSE
  /\ backedUp = FALSE
  /\ paths = {}
  /\ retained = FALSE

Preview ==
  /\ phase = "Start"
  /\ phase' = "Previewed"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

SourceChanges ==
  /\ phase \in {"Previewed", "BackedUp", "Staged", "Ready"}
  /\ ~changed
  /\ changed' = TRUE
  /\ UNCHANGED <<phase, backedUp, paths, retained>>

VerifyAndBackup ==
  /\ phase = "Previewed"
  /\ ~changed
  /\ phase' = "BackedUp"
  /\ backedUp' = ~SkipBackup
  /\ UNCHANGED <<changed, paths, retained>>

Stage ==
  /\ phase = "BackedUp"
  /\ ~changed
  /\ phase' = "Staged"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

CheckSource ==
  /\ phase = "Staged"
  /\ ~changed
  /\ phase' = "Ready"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Exchange ==
  /\ phase = "Ready"
  /\ paths' = IF IgnoreScope THEN {"Selected", "Other"} ELSE {"Selected"}
  /\ phase' = "Exchanged"
  /\ retained' = ~LoseCapture
  /\ UNCHANGED <<changed, backedUp>>

VerifyExchange ==
  /\ phase = "Exchanged"
  /\ ~changed
  /\ phase' = "Rewritten"
  /\ retained' = FALSE
  /\ UNCHANGED <<changed, backedUp, paths>>

HoldConflict ==
  /\ phase = "Exchanged"
  /\ changed
  /\ phase' = "Held"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Interrupt ==
  /\ phase \in {"Staged", "Ready", "Exchanged"}
  /\ phase' = "Held"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Refuse ==
  /\ phase \in {"Previewed", "BackedUp", "Staged"}
  /\ changed
  /\ phase' = "Refused"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Done == phase \in {"Rewritten", "Refused", "Held"} /\ UNCHANGED vars
Next ==
  Preview \/ SourceChanges \/ VerifyAndBackup \/ Stage \/ CheckSource \/ Exchange
  \/ VerifyExchange \/ HoldConflict \/ Interrupt \/ Refuse \/ Done

SelectedScopeOnly == paths \subseteq {"Selected"}
BackupBeforeReplacement == paths = {} \/ backedUp
ChangedSourcePreserved == (changed /\ paths # {}) => (retained /\ phase # "Rewritten")

=============================================================================
