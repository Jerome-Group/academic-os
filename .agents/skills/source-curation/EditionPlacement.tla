------------------------- MODULE EditionPlacement -------------------------
EXTENDS Naturals
CONSTANT IgnoreRegister
VARIABLES phase, copy, lines, side
vars == <<phase, copy, lines, side>>

Init == /\ phase = "Check" /\ copy \in {"empty", "foreign"}
        /\ lines = 0 /\ side = "absent"

Check == /\ phase = "Check"
         /\ phase' = CASE side = "captured" -> "Compare"
                        [] side = "conflict" -> "Held"
                        [] lines > 0 /\ ~IgnoreRegister -> "Done"
                        [] OTHER -> "Place"
         /\ UNCHANGED <<copy, lines, side>>

Place == /\ phase = "Place"
         /\ IF copy = "foreign" THEN /\ phase' = "Held" /\ UNCHANGED copy
                ELSE /\ phase' = "Stage" /\ copy' = "matching"
         /\ UNCHANGED <<lines, side>>

Stage == /\ phase = "Stage"
         /\ IF side = "prepared"
            THEN /\ phase' = "Recheck" /\ UNCHANGED side
            ELSE \/ /\ phase' = "Recheck" /\ side' = "prepared"
                 \/ /\ phase' = "Held" /\ UNCHANGED side
         /\ UNCHANGED <<lines, copy>>

Readback == /\ phase = "Recheck" /\ side = "prepared"
            /\ phase' \in {"Exchange", "Held"}
            /\ UNCHANGED <<copy, lines, side>>

Exchange == /\ phase = "Exchange" /\ lines < 2
            /\ lines' = lines + 1 /\ phase' = "Compare"
            /\ side' \in {"captured", "conflict"} /\ UNCHANGED copy

Compare == /\ phase = "Compare"
           /\ IF side = "captured" THEN /\ phase' = "Done" /\ side' = "absent"
                 ELSE /\ phase' = "Held" /\ UNCHANGED side
           /\ UNCHANGED <<copy, lines>>

Restart == /\ phase # "Check" /\ phase' = "Check"
           /\ UNCHANGED <<copy, lines, side>>

Next == Check \/ Place \/ Stage \/ Readback \/ Exchange \/ Compare \/ Restart
OneDecisionPerEdition == /\ lines <= 1 /\ (lines > 0 => copy = "matching")
                         /\ (phase = "Done" => lines = 1 /\ side = "absent")
=============================================================================
