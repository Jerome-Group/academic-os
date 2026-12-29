------------------------------ MODULE Papers -------------------------------
EXTENDS Naturals
CONSTANT Fault
VARIABLES phase, objects, published, retained, cover, saved
vars == <<phase, objects, published, retained, cover, saved>>

Init == /\ phase = "Mirror" /\ objects = 0 /\ published = 0
        /\ retained = TRUE /\ cover = FALSE /\ saved = 0

Scan == /\ phase = "Mirror" /\ published < 2
        /\ phase' = "Inventory"
        /\ UNCHANGED <<objects, published, retained, cover, saved>>

Fetch == /\ phase = "Inventory" /\ objects = published
         /\ phase' = "Checking" /\ objects' = objects + 1
         /\ UNCHANGED <<published, retained, cover, saved>>

Reuse == /\ phase = "Inventory" /\ objects > published
         /\ phase' = "Checking"
         /\ UNCHANGED <<objects, published, retained, cover, saved>>

Stop == /\ phase \in {"Inventory", "Checking"}
        /\ phase' = "Mirror"
        /\ retained' = (Fault # "lose")
        /\ UNCHANGED <<objects, published, cover, saved>>

Publish == /\ (phase = "Checking" \/ (phase = "Inventory" /\ Fault = "early"))
           /\ phase' = "Mirror" /\ published' = published + 1
           /\ UNCHANGED <<objects, retained, cover, saved>>

Open == /\ phase = "Mirror" /\ published > 0
        /\ phase' = "Cover" /\ cover' \in BOOLEAN
        /\ UNCHANGED <<objects, published, retained, saved>>

Hold == /\ phase = "Cover" /\ (~cover \/ saved > 0)
        /\ phase' = "Mirror"
        /\ UNCHANGED <<objects, published, retained, cover, saved>>

Prepare == /\ phase = "Cover" /\ saved = 0 /\ (cover \/ Fault = "alias")
           /\ phase' = "Pending"
           /\ UNCHANGED <<objects, published, retained, cover, saved>>

Recover == /\ phase = "Pending"
           /\ phase' = "Resume"
           /\ UNCHANGED <<objects, published, retained, cover, saved>>

Finish == /\ phase \in {"Pending", "Resume"}
          /\ phase' = "Mirror" /\ saved' = saved + 1
          /\ UNCHANGED <<objects, published, retained, cover>>

Next == Scan \/ Fetch \/ Reuse \/ Stop \/ Publish \/ Open \/ Hold \/ Prepare \/ Recover \/ Finish
VerifiedBeforePublication == published <= objects
PriorEditionRetained == retained
BoundToCover == phase \in {"Pending", "Resume"} => cover /\ saved = 0
SingleSitting == saved <= 1
=============================================================================
