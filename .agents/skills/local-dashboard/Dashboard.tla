---------------------------- MODULE Dashboard ------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, daily, weekly, shown, video, held, changed, private, alert, relation, filed, charged
vars == <<phase, daily, weekly, shown, video, held, changed, private, alert, relation, filed, charged>>
Input == {"Matched", "Failed", "Waiting", "Mismatch", "Overdue"}
Grade(v) == IF v = "Mismatch" THEN "Unknown" ELSE v

Copies == {"live", "both", "archived"}
Relation == {"Same", "EarlierOther", "LaterOther"}
Filing(v) == CASE v = "Same" -> "Processed" [] v = "LaterOther" -> "Pending" [] OTHER -> "Review"

Init == /\ phase = "Local"
        /\ daily = "Mismatch" /\ weekly = "Mismatch"
        /\ shown = "Unknown" /\ video = "Unknown"
        /\ held = FALSE /\ changed = FALSE /\ private = FALSE /\ alert = FALSE

        /\ relation = "Same" /\ filed = "Unknown"
        /\ charged = 0

Inspect == /\ phase = "Local"
           /\ phase' = "Check"
           /\ daily' \in Input /\ weekly' \in Input /\ held' \in BOOLEAN
           /\ shown' = "Unknown" /\ video' = "Unknown" /\ alert' = FALSE
           /\ relation' \in Relation /\ filed' = "Unknown"
           /\ charged' = 0
           /\ UNCHANGED <<changed,private>>

Report == /\ phase = "Check"
          /\ phase' = "Report"
          /\ shown' = IF Fault = "stale" /\ daily = "Mismatch" THEN "Matched" ELSE Grade(daily)
          /\ video' = IF Fault = "coupled" THEN Grade(daily) ELSE Grade(weekly)
          /\ private' = (Fault = "leak")
          /\ alert' = (held /\ Fault # "mask")
          /\ changed' = (Fault = "write")
          /\ filed' = IF Fault = "id" /\ relation = "EarlierOther" THEN "Processed" ELSE Filing(relation)
          /\ charged' = [copies \in Copies |-> (IF copies # "archived" THEN 1 ELSE 0)
                        + (IF copies = "archived" \/ (Fault = "sum" /\ copies = "both") THEN 1 ELSE 0)]
          /\ UNCHANGED <<daily,weekly,held,relation>>

Refresh == /\ phase = "Report" /\ phase' = "Local"
           /\ UNCHANGED <<daily,weekly,held,shown,video,changed,private,alert,relation,filed,charged>>

Next == Inspect \/ Report \/ Refresh
DailyEvidence == phase = "Report" => shown = Grade(daily)
IndependentVideo == phase = "Report" => video = Grade(weekly)
PublicFieldsOnly == ~private
LauncherFailureVisible == phase = "Report" /\ held => alert
ExactFiling == phase = "Report" => filed = Filing(relation)
ReadOnly == ~changed
OneWeekOnce == phase = "Report" => \A copy \in Copies : charged[copy] = 1
=============================================================================
