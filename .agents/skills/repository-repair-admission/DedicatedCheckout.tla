--------------------------- MODULE DedicatedCheckout ---------------------------
CONSTANT IgnoreRouteAuthority
VARIABLES phase, mode, kind, observed, head, advanced
vars == <<phase, mode, kind, observed, head, advanced>>

Init == /\ phase = "Awaiting"
        /\ mode = "unknown" /\ kind = "unknown" /\ observed = "unknown"
        /\ head = "unknown" /\ advanced = FALSE

Observe == /\ phase = "Awaiting" /\ phase' = "Observed"
           /\ mode' \in {"fresh", "check-only", "resume"}
           /\ kind' \in {"dedicated", "release"}
           /\ observed' \in {"current", "behind", "dirty", "ahead", "divergent", "non-main"}
           /\ head' = observed' /\ UNCHANGED advanced

Advance == /\ phase = "Observed" /\ observed = "behind"
           /\ ((mode = "fresh" /\ kind = "dedicated") \/ IgnoreRouteAuthority)
           /\ phase' = "Decided" /\ head' = "current" /\ advanced' = TRUE
           /\ UNCHANGED <<mode, kind, observed>>

Keep == /\ phase = "Observed" /\ ~ENABLED Advance
        /\ phase' = "Decided" /\ UNCHANGED <<mode, kind, observed, head, advanced>>

Done == phase = "Decided" /\ UNCHANGED vars
Next == Observe \/ Advance \/ Keep \/ Done

AdvanceRequiresDedicatedFreshMain ==
  ~advanced \/ (mode = "fresh" /\ kind = "dedicated" /\ observed = "behind")
AdvanceReachesCapturedMain == ~advanced \/ head = "current"
NoAdvancePreservesCheckout == phase # "Decided" \/ advanced \/ head = observed
================================================================================
