----------------------------- MODULE PinnedRefresh -----------------------------
CONSTANT IgnoreScope, SkipBackup

VARIABLES phase, changed, backedUp, paths
vars == <<phase, changed, backedUp, paths>>

Init ==
  /\ phase = "Start"
  /\ changed = FALSE
  /\ backedUp = FALSE
  /\ paths = {}

Preview ==
  /\ phase = "Start"
  /\ phase' = "Previewed"
  /\ UNCHANGED <<changed, backedUp, paths>>

SourceChanges ==
  /\ phase \in {"Previewed", "BackedUp"}
  /\ ~changed
  /\ changed' = TRUE
  /\ UNCHANGED <<phase, backedUp, paths>>

VerifyAndBackup ==
  /\ phase = "Previewed"
  /\ ~changed
  /\ phase' = "BackedUp"
  /\ backedUp' = ~SkipBackup
  /\ UNCHANGED <<changed, paths>>

Write ==
  /\ phase = "BackedUp"
  /\ ~changed
  /\ paths' = IF IgnoreScope THEN {"Selected", "Other"} ELSE {"Selected"}
  /\ phase' = "Rewritten"
  /\ UNCHANGED <<changed, backedUp>>

Refuse ==
  /\ phase \in {"Previewed", "BackedUp"}
  /\ changed
  /\ phase' = "Refused"
  /\ UNCHANGED <<changed, backedUp, paths>>

Done == phase \in {"Rewritten", "Refused"} /\ UNCHANGED vars
Next == Preview \/ SourceChanges \/ VerifyAndBackup \/ Write \/ Refuse \/ Done
SelectedScopeOnly == paths \subseteq {"Selected"}
BackupBeforeReplacement == paths = {} \/ backedUp
ChangedSourceRefuses == ~changed \/ paths = {}

=============================================================================
