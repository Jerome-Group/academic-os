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
  /\ phase \in {"Previewed", "BackedUp", "Staged", "Ready", "Exchanged",
              "Verified", "Retained", "Rewritten", "CleanupWarning", "Held"}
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
  /\ phase' = "Verified"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

MoveOriginal ==
  /\ phase = "Verified"
  /\ phase' = "Retained"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

FinishCleanup ==
  /\ phase = "Retained"
  /\ phase' = "Rewritten"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

WarnCleanup ==
  /\ phase = "Retained"
  /\ phase' = "CleanupWarning"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

HoldConflict ==
  /\ phase = "Exchanged"
  /\ changed
  /\ phase' = "Held"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Interrupt ==
  /\ phase \in {"Staged", "Ready", "Exchanged", "Verified", "Retained"}
  /\ phase' = "Held"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Refuse ==
  /\ phase \in {"Previewed", "BackedUp", "Staged"}
  /\ changed
  /\ phase' = "Refused"
  /\ UNCHANGED <<changed, backedUp, paths, retained>>

Done == phase \in {"Rewritten", "CleanupWarning", "Refused", "Held"} /\ UNCHANGED vars
Next ==
  Preview \/ SourceChanges \/ VerifyAndBackup \/ Stage \/ CheckSource \/ Exchange
  \/ VerifyExchange \/ MoveOriginal \/ FinishCleanup \/ WarnCleanup
  \/ HoldConflict \/ Interrupt \/ Refuse \/ Done

SelectedScopeOnly == paths \subseteq {"Selected"}
BackupBeforeReplacement == paths = {} \/ backedUp
ChangedSourcePreserved ==
  ((changed /\ paths # {}) => retained) /\
  (phase \in {"Retained", "Rewritten", "CleanupWarning"} => retained)

=============================================================================
