----------------------------- MODULE ContextReview -----------------------------
CONSTANTS IgnoreDrift, IgnoreSpans, IgnoreApproval
VARIABLES phase, input
vars == <<phase, input>>

Init ==
  /\ phase = "start"
  /\ input = "unknown"

ReadCandidate ==
  /\ phase = "start"
  /\ input' \in {"complete", "unresolved", "invalid-schema", "invalid-graph",
                "approved", "legacy", "stale", "partial"}
  /\ phase' = "candidate"

CheckGraph ==
  /\ phase = "candidate"
  /\ phase' = IF input \in {"invalid-schema", "invalid-graph"}
                  \/ (input = "approved" /\ ~IgnoreApproval)
                  THEN "refused" ELSE "observe"
  /\ UNCHANGED input

ComparePreview ==
  /\ phase = "observe"
  /\ phase' = IF input = "legacy" \/ (input = "stale" /\ ~IgnoreDrift)
                  THEN "refused" ELSE "check-spans"
  /\ UNCHANGED input

CheckSpans ==
  /\ phase = "check-spans"
  /\ phase' = IF input = "partial" /\ ~IgnoreSpans THEN "refused"
              ELSE IF input = "unresolved" THEN "needs-review"
              ELSE "validated"
  /\ UNCHANGED input

Done == phase \in {"refused", "needs-review", "validated"} /\ UNCHANGED vars
Next == ReadCandidate \/ CheckGraph \/ ComparePreview \/ CheckSpans \/ Done

Reported == phase \in {"validated", "needs-review"}
ReviewRequiresCurrentInputs == Reported => input \notin {"legacy", "stale"}
ReviewCoversEverySpan == Reported => input # "partial"
ReviewRequiresProposedDecisions == Reported => input \notin {"approved", "invalid-graph", "invalid-schema"}
ReviewKeepsUnresolved == (Reported /\ input = "unresolved") => phase = "needs-review"
=============================================================================
