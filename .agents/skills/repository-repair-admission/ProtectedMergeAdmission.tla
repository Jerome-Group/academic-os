------------------------- MODULE ProtectedMergeAdmission -------------------------
CONSTANTS IgnoreRules, IgnoreChecks, IgnoreProof

VARIABLES phase, observation
vars == <<phase, observation>>

Cases == {"conformance", "added-pass", "added-missing", "check-failed",
          "wrong-head", "unresolved", "rules-unavailable", "rules-loose", "classic-protection",
          "base-changed", "rules-changed", "no-hosted-checks", "local-proof-failed", "native-proof-required"}

Init == phase = "published" /\ observation = "unknown"

Observe ==
  /\ phase = "published"
  /\ observation' \in Cases
  /\ phase' = "observed"

ValidPolicy == observation \notin {"rules-unavailable", "rules-loose", "classic-protection", "base-changed", "rules-changed"}
ChecksPass == observation \notin {"added-missing", "check-failed", "wrong-head"}
LocalProofPass == observation \notin {"local-proof-failed", "native-proof-required"}
Resolved == observation # "unresolved"

Decide ==
  /\ phase = "observed"
  /\ phase' = IF (ValidPolicy \/ IgnoreRules) /\ (ChecksPass \/ IgnoreChecks)
                  /\ (LocalProofPass \/ IgnoreProof) /\ Resolved
                  THEN "merge-intent" ELSE "awaiting-checks"
  /\ UNCHANGED observation

Done ==
  /\ phase \in {"awaiting-checks", "merge-intent"}
  /\ UNCHANGED vars

Next == Observe \/ Decide \/ Done
MergeRequiresObservedPolicy == phase # "merge-intent" \/ ValidPolicy
MergeRequiresRequiredChecks == phase # "merge-intent" \/ ChecksPass
MergeRequiresLocalProof == phase # "merge-intent" \/ LocalProofPass
MergeRequiresResolvedReview == phase # "merge-intent" \/ Resolved
=================================================================================
