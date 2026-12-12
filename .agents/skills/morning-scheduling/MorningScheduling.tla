--------------------------- MODULE MorningScheduling ---------------------------
CONSTANT SkipClock
VARIABLES phase, cached, due, surfaced
vars == <<phase, cached, due, surfaced>>

Init == /\ phase = "Start" /\ cached \in BOOLEAN
        /\ due = FALSE /\ surfaced = FALSE

Check == /\ phase = "Start"
         /\ phase' = IF cached THEN "Reuse" ELSE "Read"
         /\ UNCHANGED <<cached, due, surfaced>>

Read == /\ phase = "Read" /\ phase' \in {"Observed", "Gap"}
        /\ UNCHANGED <<cached, due, surfaced>>

Review == /\ phase \in {"Observed", "Reuse"}
          /\ due' \in BOOLEAN
          /\ surfaced' = (due' /\ ~(cached /\ SkipClock))
          /\ phase' = "Checked"
          /\ UNCHANGED cached

Publish == /\ phase \in {"Checked", "Gap"}
           /\ phase' = IF phase = "Gap" THEN "Incomplete" ELSE "Reported"
           /\ UNCHANGED <<cached, due, surfaced>>

Restart == /\ phase \in {"Reported", "Incomplete", "Checked"}
           /\ phase' = "Start" /\ cached' \in BOOLEAN
           /\ due' = FALSE /\ surfaced' = FALSE

Next == Check \/ Read \/ Review \/ Publish \/ Restart
DueWorkSurvivesReuse == phase = "Reported" => (surfaced = due)
=============================================================================
