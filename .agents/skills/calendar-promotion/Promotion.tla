---------------- MODULE Promotion ----------------
EXTENDS Naturals
CONSTANT SkipMirror, SkipJournal
VARIABLES phase, effect, receipt, mirror, success, attempt
vars == <<phase, effect, receipt, mirror, success, attempt>>
Init == /\ phase = "assess" /\ effect = FALSE /\ receipt = FALSE
        /\ mirror = FALSE /\ success = FALSE /\ attempt = 1
Write == /\ phase = "assess" /\ phase' = "journal" /\ effect' = TRUE
         /\ UNCHANGED <<receipt, mirror, success, attempt>>
Journal == /\ phase = "journal" /\ phase' = "refresh"
           /\ receipt' = IF SkipJournal THEN receipt ELSE TRUE
           /\ UNCHANGED <<effect, mirror, success, attempt>>
Refresh == /\ phase = "refresh" /\ phase' = "finish"
           /\ mirror' \in BOOLEAN /\ UNCHANGED <<effect, receipt, success, attempt>>
Finish == /\ phase = "finish" /\ phase' = IF mirror \/ SkipMirror THEN "promoted" ELSE "blocked"
          /\ success' = (mirror \/ SkipMirror)
          /\ UNCHANGED <<effect, receipt, mirror, attempt>>
Retry == /\ phase \in {"promoted", "blocked"} /\ attempt < 2
         /\ phase' = "assess" /\ attempt' = attempt + 1
         /\ success' = FALSE /\ UNCHANGED <<effect, receipt, mirror>>
Done == /\ phase \in {"promoted", "blocked"} /\ UNCHANGED vars
Next == Write \/ Journal \/ Refresh \/ Finish \/ Retry \/ Done
CompletionBindsReceiptAndMirror == success => (effect /\ receipt /\ mirror)
==================================================
