----------------------- MODULE GeneratedContract9Genesis -----------------------
CONSTANT Fault
VARIABLES phase, bundle, previous, expected, written
vars == <<phase, bundle, previous, expected, written>>
Heads == {"absent", "eight", "nine"}

Init == /\ phase = "ready" /\ bundle = 1 /\ previous = "absent"
        /\ expected = "absent" /\ written = "absent"

Observe == /\ phase = "ready" /\ phase' = "observed"
           /\ bundle' \in {1, 2} /\ previous' \in Heads /\ expected' \in Heads
           /\ UNCHANGED written

CanWrite == previous = expected
            /\ IF bundle = 2 THEN previous = "absent" \/ Fault = "ignore-genesis"
                              ELSE previous # "nine"

Settle == /\ phase = "observed" /\ phase' = IF CanWrite THEN "written" ELSE "refused"
          /\ written' = IF ~CanWrite THEN previous
                         ELSE IF bundle = 2 /\ Fault # "wrong-head" THEN "nine" ELSE "eight"
          /\ UNCHANGED <<bundle, previous, expected>>

Done == phase \in {"written", "refused"} /\ UNCHANGED vars
Next == Observe \/ Settle \/ Done

Contract9RequiresGenesis == phase = "written" /\ bundle = 2 => previous = "absent" /\ expected = "absent"
SelectorMatchesBundle == phase = "written" => written = (IF bundle = 2 THEN "nine" ELSE "eight")
Contract8CannotReplace9 == ~(phase = "written" /\ bundle = 1 /\ previous = "nine")
RefusalPreservesHead == phase = "refused" => written = previous
=============================================================================
