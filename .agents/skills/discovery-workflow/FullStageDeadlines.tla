--------------------------- MODULE FullStageDeadlines ---------------------------
CONSTANT ShareDeadline
VARIABLES phase, remaining, seedStarted, journeyStarted
vars == <<phase, remaining, seedStarted, journeyStarted>>

Init ==
  /\ phase = "rule-coverage"
  /\ remaining = 1
  /\ seedStarted = FALSE
  /\ journeyStarted = FALSE

FinishRules ==
  /\ phase = "rule-coverage"
  /\ phase' = "seed"
  /\ remaining' \in {0, remaining}
  /\ UNCHANGED <<seedStarted, journeyStarted>>

RunSeed ==
  /\ phase = "seed"
  /\ phase' = "journey"
  /\ seedStarted' = (~ShareDeadline \/ remaining = 1)
  /\ remaining' \in {0, remaining}
  /\ UNCHANGED journeyStarted

RunJourney ==
  /\ phase = "journey"
  /\ phase' = "complete"
  /\ journeyStarted' = (~ShareDeadline \/ remaining = 1)
  /\ UNCHANGED <<remaining, seedStarted>>

Done == phase = "complete" /\ UNCHANGED vars
Next == FinishRules \/ RunSeed \/ RunJourney \/ Done

SeedReceivesWindow == phase \notin {"journey", "complete"} \/ seedStarted
JourneyReceivesWindow == phase # "complete" \/ journeyStarted
=================================================================================
