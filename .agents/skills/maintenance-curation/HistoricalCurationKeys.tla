------------------------- MODULE HistoricalCurationKeys -------------------------
CONSTANT IgnoreDigest
VARIABLES phase, match, digest
vars == <<phase, match, digest>>

Init == /\ phase = "Awaiting"
        /\ match = "unknown"
        /\ digest = "unknown"

Match == /\ phase = "Awaiting"
         /\ phase' = "Matched"
         /\ match' \in {"current", "exclusive-root", "ambiguous", "unrelated", "unavailable"}
         /\ UNCHANGED digest

Read == /\ phase = "Matched" /\ match = "exclusive-root"
        /\ phase' = "Checked"
        /\ digest' \in {"same", "changed", "unreadable"}
        /\ UNCHANGED match

UseCurrent == /\ phase = "Matched" /\ match = "current"
              /\ phase' = "Current"
              /\ UNCHANGED <<match, digest>>

RequireReview == /\ phase = "Matched"
                 /\ match \in {"ambiguous", "unrelated", "unavailable"}
                 /\ phase' = "Pending"
                 /\ UNCHANGED <<match, digest>>

Decide == /\ phase = "Checked"
          /\ phase' = IF digest = "same" \/ IgnoreDigest THEN "Reused" ELSE "Pending"
          /\ UNCHANGED <<match, digest>>

Done == phase \in {"Pending", "Reused", "Current"} /\ UNCHANGED vars
Next == Match \/ Read \/ UseCurrent \/ RequireReview \/ Decide \/ Done

ReuseNeedsExactBytes == phase # "Reused" \/ digest = "same"
ReuseNeedsExclusiveRoot == phase # "Reused" \/ match = "exclusive-root"
CurrentDecisionKeepsPriority == match # "current" \/ phase \in {"Matched", "Current"}
=============================================================================
