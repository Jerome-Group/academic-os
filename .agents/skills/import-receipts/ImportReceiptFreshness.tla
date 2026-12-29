------------------------- MODULE ImportReceiptFreshness -------------------------
CONSTANTS IgnoreFreshness, IgnoreSnapshot
VARIABLES mode, schedule, evidence, status, released, weekly, filed

vars == <<mode, schedule, evidence, status, released, weekly, filed>>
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
  /\ weekly = "waiting"
  /\ filed = 0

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
  /\ UNCHANGED <<mode, schedule, evidence, weekly, filed>>

CanCheck == mode = "scheduled" /\ schedule = "timely" /\ status # "unreported"
            /\ evidence \in {"complete", "partialPassed"}

CheckWeekly ==
  /\ CanCheck /\ weekly = "waiting"
  /\ weekly' \in {"fresh", "changed", "missed", "interrupted"}
  /\ filed' = IF weekly' = "fresh" \/ (IgnoreSnapshot /\ weekly' = "changed") THEN 1 ELSE 0
  /\ UNCHANGED <<mode, schedule, evidence, status, released>>

Repeat ==
  /\ CanCheck /\ weekly = "fresh" /\ weekly' = "replayed"
  /\ UNCHANGED <<mode, schedule, evidence, status, released, filed>>

Done == status # "unreported" /\ (~CanCheck \/ weekly \notin {"waiting", "fresh"}) /\ UNCHANGED vars
Next == Report \/ CheckWeekly \/ Repeat \/ Done

WeeklyRequiresPinnedAttempt ==
  filed = IF weekly \in {"fresh","replayed"} THEN 1 ELSE 0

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
