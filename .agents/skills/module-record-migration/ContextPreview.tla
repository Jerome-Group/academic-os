----------------------------- MODULE ContextPreview -----------------------------
CONSTANTS IgnoreChange, DropSpan
VARIABLES phase, authority, current, covered
vars == <<phase, authority, current, covered>>

Init ==
  /\ phase = "start"
  /\ authority = "unknown"
  /\ current = TRUE
  /\ covered = FALSE

Observe ==
  /\ phase = "start"
  /\ authority' \in {"legacy", "selected", "invalid"}
  /\ phase' = "observed"
  /\ UNCHANGED <<current, covered>>

Refuse ==
  /\ phase = "observed"
  /\ authority = "invalid"
  /\ phase' = "refused"
  /\ UNCHANGED <<authority, current, covered>>

Partition ==
  /\ phase = "observed"
  /\ authority \in {"legacy", "selected"}
  /\ covered' = ~DropSpan
  /\ phase' = "partitioned"
  /\ UNCHANGED <<authority, current>>

Confirm ==
  /\ phase = "partitioned"
  /\ current' \in BOOLEAN
  /\ phase' = "checked"
  /\ UNCHANGED <<authority, covered>>

Return ==
  /\ phase = "checked"
  /\ phase' = IF current \/ IgnoreChange THEN "previewed" ELSE "refused"
  /\ UNCHANGED <<authority, current, covered>>

Done == phase \in {"previewed", "refused"} /\ UNCHANGED vars
Next == Observe \/ Refuse \/ Partition \/ Confirm \/ Return \/ Done

PreviewRequiresCurrentInputs == phase # "previewed" \/ current
PreviewCoversEveryByte == phase # "previewed" \/ covered
PreviewRequiresKnownAuthority == phase # "previewed" \/ authority \in {"legacy", "selected"}
=============================================================================
