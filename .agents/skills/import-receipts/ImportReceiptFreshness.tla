------------------------- MODULE ImportReceiptFreshness -------------------------
CONSTANT IgnoreFreshness
VARIABLES mode, schedule, evidence, status, released

vars == <<mode, schedule, evidence, status, released>>
Unavailable == {"missing", "legacy", "invalid"}
ManualReceipts == Unavailable \cup {"complete", "partialPassed", "partialFailed",
                                    "running", "refused", "failed"}
ScheduledReceipts == ManualReceipts \ {"running"}

Init ==
  /\ \/ /\ mode = "disconnected"
        /\ schedule = "none"
        /\ evidence = "unchecked"
     \/ /\ mode = "manual"
        /\ schedule = "none"
        /\ evidence \in ManualReceipts
     \/ /\ mode = "scheduled"
        /\ \/ /\ schedule \in {"future", "mismatch", "unavailable"}
              /\ evidence = "unchecked"
           \/ /\ schedule = "timely"
              /\ evidence \in ScheduledReceipts
           \/ /\ schedule \in {"pending", "missed", "held"}
              /\ evidence \in ScheduledReceipts \cup {"waiting"}
  /\ status = "unreported"
  /\ released = FALSE

Report ==
  /\ status = "unreported"
  /\ status' =
       CASE mode = "disconnected" -> "skipped"
         [] schedule = "unavailable" -> "unobserved"
         [] schedule \in {"future", "mismatch"} -> "invalid"
         [] evidence = "waiting" -> schedule
         [] evidence \in {"partialPassed", "partialFailed"} -> "partial"
         [] evidence # "complete" -> evidence
         [] mode = "manual" -> "verified"
         [] schedule = "timely" \/ (IgnoreFreshness /\ schedule = "missed") -> "current"
         [] OTHER -> schedule
  /\ released' = ((status' \in {"current", "verified"})
                  \/ (mode = "manual" /\ evidence = "partialPassed"))
  /\ UNCHANGED <<mode, schedule, evidence>>

Done == status # "unreported" /\ UNCHANGED vars
Next == Report \/ Done

CurrentRequiresVerifiedScheduledCompletion ==
  status # "current" \/ (mode = "scheduled" /\ schedule = "timely" /\ evidence = "complete")

OnlyVerifiedEditionsAreReleased ==
  released =>
    \/ mode = "scheduled" /\ schedule = "timely" /\ evidence = "complete"
    \/ mode = "manual" /\ evidence \in {"complete", "partialPassed"}

PartialEvidenceRemainsPartial ==
  evidence \in {"partialPassed", "partialFailed"} /\ status # "unreported" =>
    status = "partial"

UnavailableEvidenceRetainsItsStatus ==
  evidence \in Unavailable /\ status # "unreported" => status = evidence

UnfinishedEvidenceRetainsItsStatus ==
  evidence \in {"running", "failed", "refused"} /\ status # "unreported" =>
    status = evidence
=============================================================================
