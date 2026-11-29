----------------------------- MODULE WorkspaceCompletion -----------------------------
CONSTANT IgnoreChangedPath, SkipIntent, ReceiptBeforeCleanup
VARIABLES phase, owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified
vars == <<phase, owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Init == /\ phase = "Requested" /\ owner = FALSE /\ current = TRUE
        /\ intent = FALSE /\ created = FALSE /\ claimed = FALSE /\ verified = FALSE /\ cleaned = FALSE /\ readbackCurrent = TRUE /\ aliasSafe = TRUE
Own == /\ phase = "Requested" /\ phase' = "Owned" /\ owner' = TRUE
       /\ UNCHANGED <<current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Change == /\ phase \in {"Owned", "Retained"} /\ current /\ current' = FALSE
          /\ UNCHANGED <<phase, owner, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Retain == /\ phase = "Owned" /\ current /\ phase' = "Retained" /\ intent' = TRUE
          /\ UNCHANGED <<owner, current, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Create == /\ (phase = "Retained" \/ (SkipIntent /\ phase = "Owned"))
          /\ (current \/ IgnoreChangedPath) /\ phase' = "Created" /\ created' = TRUE
          /\ UNCHANGED <<owner, current, intent, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Claim == /\ phase = "Created" /\ phase' = "Claimed" /\ claimed' = TRUE
         /\ UNCHANGED <<owner, current, intent, created, verified, cleaned, readbackCurrent, aliasSafe>>
Interrupt == /\ phase \in {"Created", "Claimed"} /\ phase' = "Interrupted"
             /\ UNCHANGED <<owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Resume == /\ phase = "Interrupted" /\ claimed /\ phase' = "Claimed"
          /\ UNCHANGED <<owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Refuse == /\ ((phase \in {"Owned", "Retained"} /\ ~current) \/ (phase = "Interrupted" /\ ~claimed))
          /\ phase' = "Refused"
          /\ UNCHANGED <<owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
AliasChange == /\ phase = "Claimed" /\ aliasSafe /\ aliasSafe' = FALSE
               /\ UNCHANGED <<phase, owner, current, intent, created, claimed, cleaned, readbackCurrent, verified>>
LateChange == /\ phase \in {"Claimed", "Cleaned"} /\ readbackCurrent /\ readbackCurrent' = FALSE
              /\ UNCHANGED <<phase, owner, current, intent, created, claimed, cleaned, aliasSafe, verified>>
Cleanup == /\ phase = "Claimed" /\ aliasSafe /\ phase' = "Cleaned" /\ cleaned' = TRUE
           /\ UNCHANGED <<owner, current, intent, created, claimed, readbackCurrent, aliasSafe, verified>>
LateRefuse == /\ ((phase = "Claimed" /\ ~aliasSafe) \/ (phase = "Cleaned" /\ ~readbackCurrent))
              /\ phase' = "Refused"
              /\ UNCHANGED <<owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe, verified>>
Reread == /\ ((phase = "Cleaned" /\ readbackCurrent) \/ (ReceiptBeforeCleanup /\ phase = "Claimed"))
          /\ phase' = "Verified" /\ verified' = TRUE
          /\ UNCHANGED <<owner, current, intent, created, claimed, cleaned, readbackCurrent, aliasSafe>>
Done == /\ phase \in {"Verified", "Refused"} /\ UNCHANGED vars
Next == Own \/ Change \/ Retain \/ Create \/ Claim \/ Interrupt \/ Resume \/ Refuse \/ AliasChange \/ LateChange \/ Cleanup \/ LateRefuse \/ Reread \/ Done
CreateRequiresCurrent == ~created \/ (owner /\ current)
CreateRequiresIntent == ~created \/ intent
ReceiptRequiresReadback == ~verified \/ (cleaned /\ readbackCurrent /\ aliasSafe)
ReceiptRequiresClaim == ~verified \/ (created /\ claimed /\ intent /\ owner)
=============================================================================
