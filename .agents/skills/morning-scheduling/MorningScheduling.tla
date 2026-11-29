------------------------------ MODULE MorningScheduling ------------------------------
CONSTANTS IgnoreCapacity, PublishEarly
Targets == {1, 2, 3}
VARIABLES phase, active, completed
vars == <<phase, active, completed>>
Assigned == active \cup completed
NextTarget == CASE 1 \notin Assigned -> 1
                [] 2 \notin Assigned -> 2
                [] OTHER -> 3
HasSlot == active = {} \/ \E module \in Targets: active = {module}

Init == /\ phase = "Prelude"
        /\ active = {}
        /\ completed = {}

Begin == /\ phase = "Prelude" /\ phase' = "Modules"
         /\ UNCHANGED <<active, completed>>

Start == /\ phase = "Modules" /\ Assigned # Targets
         /\ (HasSlot \/ IgnoreCapacity)
         /\ active' = active \cup {NextTarget}
         /\ UNCHANGED <<phase, completed>>

Finish == /\ phase = "Modules"
          /\ \E module \in active:
               /\ active' = active \ {module}
               /\ completed' = completed \cup {module}
          /\ UNCHANGED phase

Report == /\ phase = "Modules"
          /\ (completed = Targets \/ (PublishEarly /\ active # {}))
          /\ phase' = "Reported" /\ UNCHANGED <<active, completed>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == Begin \/ Start \/ Finish \/ Report \/ Done

WithinCapacity == active # Targets
OnePassPerTarget == active \cap completed = {} /\ Assigned \in {{}, {1}, {1, 2}, Targets}
PreludeBeforeModules == phase # "Prelude" \/ (active = {} /\ completed = {})
ReportAfterAllModules == phase # "Reported" \/ completed = Targets
=============================================================================
