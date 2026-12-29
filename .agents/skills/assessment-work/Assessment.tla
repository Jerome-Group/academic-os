------------------------------ MODULE Assessment ------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, saved, parent, drift, verified
vars == <<phase, saved, parent, drift, verified>>

Init == /\ phase = "Inspect" /\ saved = 0 /\ parent = 0
        /\ drift = FALSE /\ verified = TRUE

Review == /\ phase = "Inspect" /\ saved < 2
          /\ phase' = "Plan" /\ parent' = saved /\ drift' = FALSE
          /\ UNCHANGED <<saved, verified>>

Edit == /\ phase = "Plan" /\ ~drift
        /\ drift' = TRUE
        /\ UNCHANGED <<phase, saved, parent, verified>>

CompetingSave == /\ phase = "Plan" /\ saved = parent /\ saved < 2
                 /\ saved' = saved + 1
                 /\ UNCHANGED <<phase, parent, drift, verified>>

Exact == ~drift /\ saved = parent

Prepare == /\ phase = "Plan" /\ saved < 2
           /\ (Exact \/ (Fault = "skip" /\ drift))
           /\ phase' = "Writing"
           /\ UNCHANGED <<saved, parent, drift, verified>>

Interrupt == /\ phase \in {"Writing", "Staged"}
             /\ phase' = IF Fault = "partial" THEN "Torn" ELSE "Inspect"
             /\ UNCHANGED <<saved, parent, drift, verified>>

Sync == /\ phase = "Writing"
        /\ phase' = "Staged"
        /\ UNCHANGED <<saved, parent, drift, verified>>

Append == /\ phase = "Staged"
          /\ phase' = "Readback" /\ saved' = saved + 1
          /\ verified' = Exact /\ UNCHANGED <<parent, drift>>

Hold == /\ phase = "Plan" /\ ~Exact
        /\ phase' = "Held" /\ UNCHANGED <<saved, parent, drift, verified>>

Reopen == /\ phase \in {"Held","Readback"}
          /\ phase' = IF phase = "Held" THEN "Inspect" ELSE "Saved"
          /\ UNCHANGED <<saved, parent, drift, verified>>

Retry == /\ phase = "Saved"
         /\ phase' = "Inspect"
         /\ saved' = IF Fault = "repeat" THEN saved + 1 ELSE saved
         /\ UNCHANGED <<parent, drift, verified>>

Next == Prepare \/ Interrupt \/ Sync \/ Review \/ Edit \/ CompetingSave \/ Append \/ Hold \/ Reopen \/ Retry
CompleteCheckpoint == phase # "Torn"
ReviewedBeforeSave == verified
OneRevisionPerChange == saved <= 2 /\ (phase = "Inspect" => saved <= parent + 1)
=============================================================================
