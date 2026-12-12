---------------- MODULE Promotion ----------------
EXTENDS Naturals
CONSTANT SkipMirror, SkipJournal, SkipTombstone
VARIABLES operation, phase, effect, receipt, mirror, tombstone, success, attempt
vars == <<operation, phase, effect, receipt, mirror, tombstone, success, attempt>>
Init == /\ operation \in {"create", "cancel"}
        /\ phase = "assess" /\ effect = FALSE /\ receipt = FALSE
        /\ mirror = FALSE /\ tombstone = FALSE /\ success = FALSE /\ attempt = 1
Write == /\ phase = "assess" /\ phase' = "journal" /\ effect' = TRUE
         /\ UNCHANGED <<operation, receipt, mirror, tombstone, success, attempt>>
Journal == /\ phase = "journal" /\ phase' = "refresh"
           /\ receipt' = IF SkipJournal THEN receipt ELSE TRUE
           /\ UNCHANGED <<operation, effect, mirror, tombstone, success, attempt>>
Refresh == /\ phase = "refresh" /\ phase' = "finish"
           /\ mirror' \in (IF operation = "create" THEN BOOLEAN ELSE {FALSE})
           /\ tombstone' \in (IF operation = "cancel" THEN BOOLEAN ELSE {FALSE})
           /\ UNCHANGED <<operation, effect, receipt, success, attempt>>
MayComplete == IF operation = "create" THEN mirror \/ SkipMirror ELSE tombstone \/ SkipTombstone
Finish == /\ phase = "finish" /\ phase' = IF MayComplete THEN "promoted" ELSE "blocked"
          /\ success' = MayComplete
          /\ UNCHANGED <<operation, effect, receipt, mirror, tombstone, attempt>>
Retry == /\ phase \in {"promoted", "blocked"} /\ attempt < 2
         /\ phase' = "assess" /\ attempt' = attempt + 1
         /\ success' = FALSE /\ UNCHANGED <<operation, effect, receipt, mirror, tombstone>>
Done == /\ phase \in {"promoted", "blocked"} /\ UNCHANGED vars
Next == Write \/ Journal \/ Refresh \/ Finish \/ Retry \/ Done
CompletionBindsReceiptAndMirror == success => (effect /\ receipt /\ (operation = "create" => mirror))
CancellationBindsTombstone == (success /\ operation = "cancel") => tombstone
==================================================
