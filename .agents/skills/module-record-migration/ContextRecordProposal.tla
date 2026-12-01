------------------------- MODULE ContextRecordProposal -------------------------
CONSTANTS BypassReview, BypassCoverage, GrantAuthority
VARIABLES review, coverage, phase, authority

vars == <<review, coverage, phase, authority>>

Init ==
  /\ review \in {"current-valid", "refused"}
  /\ coverage \in {"complete", "unresolved"}
  /\ phase = "inspect"
  /\ authority = "none"

Report ==
  /\ phase = "inspect"
  /\ phase' =
    IF /\ (BypassReview \/ review = "current-valid")
       /\ (BypassCoverage \/ coverage = "complete")
    THEN "proposed"
    ELSE "refused"
  /\ authority' =
    IF phase' = "proposed"
    THEN IF GrantAuthority THEN "selected" ELSE "unadmitted"
    ELSE "none"
  /\ UNCHANGED <<review, coverage>>

Done == /\ phase # "inspect"
        /\ UNCHANGED vars

Next == Report \/ Done
Spec == Init /\ [][Next]_vars

ProposalRequiresCurrentReview == phase = "proposed" => review = "current-valid"
ProposalRequiresCompleteCoverage == phase = "proposed" => coverage = "complete"
ProposalIsUnadmitted == phase = "proposed" => authority = "unadmitted"
CompleteReportsProposal ==
  (phase # "inspect" /\ review = "current-valid" /\ coverage = "complete") => phase = "proposed"
=============================================================================
