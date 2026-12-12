------------------------- MODULE EditionPlacement -------------------------
EXTENDS Naturals
CONSTANT IgnoreRegister
VARIABLES phase, copy, lines
vars == <<phase, copy, lines>>

Init == /\ phase = "Check" /\ copy \in {"empty", "foreign"} /\ lines = 0

Check == /\ phase = "Check"
         /\ phase' = IF lines > 0 /\ ~IgnoreRegister THEN "Done" ELSE "Place"
         /\ UNCHANGED <<copy, lines>>

Place == /\ phase = "Place"
         /\ IF copy = "foreign" THEN /\ phase' = "Held" /\ UNCHANGED copy
                ELSE /\ phase' = "CheckBytes" /\ copy' = "matching"
         /\ UNCHANGED lines

Readback == /\ phase = "CheckBytes" /\ copy = "matching"
            /\ phase' \in {"Append", "Held"} /\ UNCHANGED <<copy, lines>>

Append == /\ phase = "Append" /\ lines < 2
          /\ lines' = lines + 1 /\ phase' = "Done" /\ UNCHANGED copy

Restart == /\ phase \in {"CheckBytes","Append","Done","Held"}
           /\ phase' = "Check" /\ UNCHANGED <<copy, lines>>

Next == Check \/ Place \/ Readback \/ Append \/ Restart
OneDecisionPerEdition == lines <= 1 /\ (lines > 0 => copy = "matching")
=============================================================================
