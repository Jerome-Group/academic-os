---- MODULE AuthoritySelection ----
CONSTANTS FallbackFromInvalid, SelectStaged
VARIABLES phase, canonical, staged, selected
state == <<phase, canonical, staged, selected>>

Init ==
  /\ phase = "Pending"
  /\ canonical = "Unknown"
  /\ staged = FALSE
  /\ selected = "None"

Observe ==
  /\ phase = "Pending"
  /\ canonical' \in {"Absent", "Valid", "Invalid"}
  /\ staged' \in BOOLEAN
  /\ phase' = "Observed"
  /\ UNCHANGED selected

Select ==
  /\ phase = "Observed"
  /\ selected' = CASE canonical = "Valid" -> "JSON"
                    [] canonical = "Invalid" -> IF FallbackFromInvalid THEN "YAML" ELSE "Refused"
                    [] OTHER -> IF SelectStaged /\ staged THEN "JSON" ELSE "YAML"
  /\ phase' = "Settled"
  /\ UNCHANGED <<canonical, staged>>

Done == phase = "Settled" /\ UNCHANGED state
Next == Observe \/ Select \/ Done

CanonicalWins == phase = "Settled" /\ canonical = "Valid" => selected = "JSON"
InvalidNeverFallsBack == phase = "Settled" /\ canonical = "Invalid" => selected = "Refused"
StagingDoesNotSelect == phase = "Settled" /\ canonical = "Absent" => selected = "YAML"
====
