--------------------------- MODULE MorningScheduling ---------------------------
CONSTANTS SkipClock, HideFailure
VARIABLES phase, cached, due, surfaced, accessOnly
vars == <<phase, cached, due, surfaced, accessOnly>>

Init == /\ phase = "Start" /\ cached \in BOOLEAN
        /\ accessOnly \in BOOLEAN
        /\ due = FALSE /\ surfaced = FALSE

Check == /\ phase = "Start"
         /\ phase' = IF cached THEN "Reuse" ELSE "Read"
         /\ UNCHANGED <<cached, due, surfaced, accessOnly>>

Read == /\ phase = "Read" /\ phase' \in {"Observed", "Gap"}
        /\ UNCHANGED <<cached, due, surfaced, accessOnly>>

Review == /\ phase \in {"Observed", "Reuse"}
          /\ due' \in BOOLEAN
          /\ surfaced' = (due' /\ ~(cached /\ SkipClock))
          /\ phase' = "Checked"
          /\ UNCHANGED <<cached, accessOnly>>

Publish == /\ phase \in {"Checked", "Gap"}
           /\ phase' = IF phase = "Gap" THEN
                   IF HideFailure /\ accessOnly THEN "Waiting" ELSE "Incomplete"
                         ELSE IF accessOnly THEN "Waiting" ELSE "Reported"
           /\ accessOnly' = (accessOnly /\ phase # "Gap")
           /\ UNCHANGED <<cached, due, surfaced>>

Restart == /\ phase \in {"Reported", "Waiting", "Incomplete", "Checked"}
           /\ phase' = "Start" /\ cached' \in BOOLEAN
           /\ due' = FALSE /\ surfaced' = FALSE /\ accessOnly' \in BOOLEAN

Next == Check \/ Read \/ Review \/ Publish \/ Restart
DueWorkSurvivesReuse == phase \in {"Reported", "Waiting"} => (surfaced = due)
WaitingNeedsAccessEvidence == phase = "Waiting" => accessOnly
=============================================================================
