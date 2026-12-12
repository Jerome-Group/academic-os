--------------------------- MODULE DriveInventory ---------------------------
EXTENDS Naturals
CONSTANT TrustPartial
VARIABLES phase, cursorSeen, retried, response
vars == <<phase, cursorSeen, retried, response>>

Init == /\ phase = "listing" /\ cursorSeen = FALSE /\ retried = FALSE /\ response = "none"

Read == /\ phase = "listing"
        /\ response' \in {"final", "cursor", "bad-token", "incomplete", "rate-limited"}
        /\ phase' = "received"
        /\ UNCHANGED <<cursorSeen, retried>>

Advance == /\ phase = "received" /\ response = "cursor" /\ ~cursorSeen
           /\ cursorSeen' = TRUE /\ retried' = FALSE
           /\ phase' = "listing"
           /\ UNCHANGED response

Retry == /\ phase = "received" /\ response = "rate-limited" /\ ~retried
         /\ retried' = TRUE /\ phase' = "listing"
         /\ UNCHANGED <<cursorSeen, response>>

Finish == /\ phase = "received"
          /\ (response # "cursor" \/ cursorSeen)
          /\ (response # "rate-limited" \/ retried)
          /\ phase' = IF response = "final" \/ TrustPartial THEN "complete" ELSE "partial"
          /\ UNCHANGED <<cursorSeen, retried, response>>

Done == phase \in {"complete", "partial"} /\ UNCHANGED vars
Next == Read \/ Advance \/ Retry \/ Finish \/ Done
NoPartialSuccess == phase = "complete" => response = "final"
=============================================================================
