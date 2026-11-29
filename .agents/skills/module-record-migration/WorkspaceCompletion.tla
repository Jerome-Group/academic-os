----------------------------- MODULE WorkspaceCompletion -----------------------------
CONSTANT IgnoreChangedPath, SkipIntent
VARIABLES phase, owner, current, intent, created, claimed, verified
vars == <<phase, owner, current, intent, created, claimed, verified>>
Init == /\ phase = "Requested" /\ owner = FALSE /\ current = TRUE
        /\ intent = FALSE /\ created = FALSE /\ claimed = FALSE /\ verified = FALSE
Own == /\ phase = "Requested" /\ phase' = "Owned" /\ owner' = TRUE
       /\ UNCHANGED <<current, intent, created, claimed, verified>>
Change == /\ phase \in {"Owned", "Retained"} /\ current /\ current' = FALSE
          /\ UNCHANGED <<phase, owner, intent, created, claimed, verified>>
Retain == /\ phase = "Owned" /\ current /\ phase' = "Retained" /\ intent' = TRUE
          /\ UNCHANGED <<owner, current, created, claimed, verified>>
Create == /\ (phase = "Retained" \/ (SkipIntent /\ phase = "Owned"))
          /\ (current \/ IgnoreChangedPath) /\ phase' = "Created" /\ created' = TRUE
          /\ UNCHANGED <<owner, current, intent, claimed, verified>>
Claim == /\ phase = "Created" /\ phase' = "Claimed" /\ claimed' = TRUE
         /\ UNCHANGED <<owner, current, intent, created, verified>>
Interrupt == /\ phase \in {"Created", "Claimed"} /\ phase' = "Interrupted"
             /\ UNCHANGED <<owner, current, intent, created, claimed, verified>>
Resume == /\ phase = "Interrupted" /\ claimed /\ phase' = "Claimed"
          /\ UNCHANGED <<owner, current, intent, created, claimed, verified>>
Refuse == /\ ((phase \in {"Owned", "Retained"} /\ ~current) \/ (phase = "Interrupted" /\ ~claimed))
          /\ phase' = "Refused"
          /\ UNCHANGED <<owner, current, intent, created, claimed, verified>>
Reread == /\ phase = "Claimed" /\ phase' = "Verified" /\ verified' = TRUE
          /\ UNCHANGED <<owner, current, intent, created, claimed>>
Done == /\ phase \in {"Verified", "Refused"} /\ UNCHANGED vars
Next == Own \/ Change \/ Retain \/ Create \/ Claim \/ Interrupt \/ Resume \/ Refuse \/ Reread \/ Done
CreateRequiresCurrent == ~created \/ (owner /\ current)
CreateRequiresIntent == ~created \/ intent
ReceiptRequiresClaim == ~verified \/ (created /\ claimed /\ intent /\ owner)
=============================================================================
