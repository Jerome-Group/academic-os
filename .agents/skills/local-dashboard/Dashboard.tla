---------------------------- MODULE Dashboard ------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, daily, weekly, shown, video, held, changed, private, alert
vars == <<phase, daily, weekly, shown, video, held, changed, private, alert>>
Input == {"Matched", "Failed", "Waiting", "Mismatch", "Overdue"}
Grade(v) == IF v = "Mismatch" THEN "Unknown" ELSE v

Init == /\ phase = "Local"
        /\ daily = "Mismatch" /\ weekly = "Mismatch"
        /\ shown = "Unknown" /\ video = "Unknown"
        /\ held = FALSE /\ changed = FALSE /\ private = FALSE /\ alert = FALSE

Inspect == /\ phase = "Local"
           /\ phase' = "Check"
           /\ daily' \in Input /\ weekly' \in Input /\ held' \in BOOLEAN
           /\ shown' = "Unknown" /\ video' = "Unknown" /\ alert' = FALSE
           /\ UNCHANGED <<changed,private>>

Report == /\ phase = "Check"
          /\ phase' = "Report"
          /\ shown' = IF Fault = "stale" /\ daily = "Mismatch" THEN "Matched" ELSE Grade(daily)
          /\ video' = IF Fault = "coupled" THEN Grade(daily) ELSE Grade(weekly)
          /\ private' = (Fault = "leak")
          /\ alert' = (held /\ Fault # "mask")
          /\ changed' = (Fault = "write")
          /\ UNCHANGED <<daily,weekly,held>>

Refresh == /\ phase = "Report" /\ phase' = "Local"
           /\ UNCHANGED <<daily,weekly,held,shown,video,changed,private,alert>>

Next == Inspect \/ Report \/ Refresh
DailyEvidence == phase = "Report" => shown = Grade(daily)
IndependentVideo == phase = "Report" => video = Grade(weekly)
PublicFieldsOnly == ~private
LauncherFailureVisible == phase = "Report" /\ held => alert
ReadOnly == ~changed
=============================================================================
