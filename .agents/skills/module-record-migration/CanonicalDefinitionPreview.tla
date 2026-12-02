----------------------- MODULE CanonicalDefinitionPreview -----------------------
CONSTANT IgnoreClosingObservation
VARIABLES phase, source, identity, competing, closing
vars == <<phase, source, identity, competing, closing>>

Init ==
  /\ phase = "start"
  /\ source = "missing"
  /\ identity = "invalid"
  /\ competing = FALSE
  /\ closing = "unread"

Observe ==
  /\ phase = "start"
  /\ phase' = "observed"
  /\ source' \in {"missing", "invalid", "stale", "exact"}
  /\ identity' \in {"invalid", "mismatched", "matched"}
  /\ competing' \in BOOLEAN
  /\ UNCHANGED closing

CanProject == source = "exact" /\ identity = "matched" /\ ~competing

Project ==
  /\ phase = "observed"
  /\ phase' = IF CanProject THEN "projected" ELSE "refused"
  /\ UNCHANGED <<source, identity, competing, closing>>

Confirm ==
  /\ phase = "projected"
  /\ phase' = "confirmed"
  /\ closing' \in {"unchanged", "source-changed", "identity-changed", "authority-changed"}
  /\ UNCHANGED <<source, identity, competing>>

Return ==
  /\ phase = "confirmed"
  /\ phase' = IF closing = "unchanged" \/ IgnoreClosingObservation
                THEN "previewed" ELSE "refused"
  /\ UNCHANGED <<source, identity, competing, closing>>

Done == phase \in {"previewed", "refused"} /\ UNCHANGED vars
Next == Observe \/ Project \/ Confirm \/ Return \/ Done

PreviewRequiresOneExactDefinition == phase # "previewed" \/ (source = "exact" /\ ~competing)
PreviewRequiresMatchingIdentity == phase # "previewed" \/ identity = "matched"
PreviewRequiresEqualObservations == phase # "previewed" \/ closing = "unchanged"
================================================================================
