---------------------------- MODULE RecordPreview ----------------------------
CONSTANT IgnoreDestination

VARIABLES phase, observation, entry
vars == <<phase, observation, entry>>
Observations == {"Missing", "Legacy", "Unreadable", "UnsafeValue",
                 "Both", "JsonOnly", "CanonicalHead"}

Init == /\ phase = "Starting" /\ observation = "Missing" /\ entry = "none"

ObservePaths ==
  /\ phase = "Starting"
  /\ phase' = "Observed"
  /\ observation' \in Observations
  /\ UNCHANGED entry

PreviewRecord ==
  /\ phase = "Observed"
  /\ phase' = "Previewed"
  /\ entry' = CASE observation = "Legacy" -> "candidate"
             [] observation = "Both" /\ IgnoreDestination -> "candidate"
             [] observation = "Missing" -> "absent"
             [] OTHER -> "refused"
  /\ UNCHANGED observation

Done == phase = "Previewed" /\ UNCHANGED vars
Next == ObservePaths \/ PreviewRecord \/ Done

CandidateHasSoleLegacyAuthority ==
  phase # "Previewed" \/ entry # "candidate" \/ observation = "Legacy"

ExistingTargetRefuses ==
  phase # "Previewed" \/ observation \notin {"Both", "JsonOnly", "CanonicalHead"}
    \/ entry = "refused"

AbsentRemainsAbsent ==
  phase # "Previewed" \/ observation # "Missing" \/ entry = "absent"

=============================================================================
