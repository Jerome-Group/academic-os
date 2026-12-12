---- MODULE AuthoritySelection ----
CONSTANTS FallbackFromInvalid, SelectStaged, IgnoreClosingKind, IgnoreClosingDigest
VARIABLES phase, canonical, staged, selected, kindChanged, digestChanged
state == <<phase, canonical, staged, selected, kindChanged, digestChanged>>

Init ==
  /\ phase = "Pending"
  /\ canonical = "Unknown"
  /\ staged = FALSE
  /\ selected = "None"
  /\ kindChanged = FALSE
  /\ digestChanged = FALSE

Observe ==
  /\ phase = "Pending"
  /\ canonical' \in {"Absent", "Valid", "Invalid"}
  /\ staged' \in BOOLEAN
  /\ phase' = "Observed"
  /\ UNCHANGED <<selected, kindChanged, digestChanged>>

Select ==
  /\ phase = "Observed"
  /\ LET authority == CASE canonical = "Valid" -> "JSON"
                           [] canonical = "Invalid" -> IF FallbackFromInvalid THEN "YAML" ELSE "Refused"
                           [] OTHER -> IF SelectStaged /\ staged THEN "JSON" ELSE "YAML"
     IN /\ selected' = authority
        /\ phase' = IF authority = "Refused" THEN "Refused" ELSE "Reading"
  /\ UNCHANGED <<canonical, staged, kindChanged, digestChanged>>

ObserveClosing ==
  /\ phase = "Reading"
  /\ phase' = "Checking"
  /\ kindChanged' \in BOOLEAN
  /\ digestChanged' \in BOOLEAN
  /\ UNCHANGED <<canonical, staged, selected>>

CheckClosing ==
  /\ phase = "Checking"
  /\ phase' = IF (~kindChanged \/ IgnoreClosingKind) /\ (~digestChanged \/ IgnoreClosingDigest)
              THEN "Returned" ELSE "Refused"
  /\ UNCHANGED <<canonical, staged, selected, kindChanged, digestChanged>>

Done == phase \in {"Returned", "Refused"} /\ UNCHANGED state
Next == Observe \/ Select \/ ObserveClosing \/ CheckClosing \/ Done

HasSelection == phase \in {"Reading", "Checking", "Returned", "Refused"}
CanonicalWins == HasSelection /\ canonical = "Valid" => selected = "JSON"
InvalidNeverFallsBack == HasSelection /\ canonical = "Invalid" => selected = "Refused"
StagingDoesNotSelect == HasSelection /\ canonical = "Absent" => selected = "YAML"
ReturnedControlsRequireStableAuthority == phase = "Returned" => (~kindChanged /\ ~digestChanged)
====
