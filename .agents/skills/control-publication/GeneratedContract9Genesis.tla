----------------------- MODULE GeneratedContract9Genesis -----------------------
CONSTANT Fault
VARIABLES phase, bundle, previous, expected, nativeMember, shapeValid, earlierSettled, written
vars == <<phase, bundle, previous, expected, nativeMember, shapeValid, earlierSettled, written>>
Heads == {"absent", "eight", "nine"}
Contract9 == bundle \in {2, 3}

Init == /\ phase = "ready" /\ bundle = 1 /\ previous = "absent"
        /\ expected = "absent" /\ nativeMember = "missing" /\ written = "absent"
        /\ shapeValid = TRUE /\ earlierSettled = FALSE

Observe == /\ phase = "ready" /\ phase' = "observed"
           /\ bundle' \in {1, 2, 3} /\ previous' \in Heads /\ expected' \in Heads
           /\ nativeMember' \in {"missing", "matching", "different"}
           /\ shapeValid' \in (IF bundle' = 3 THEN BOOLEAN ELSE {TRUE})
           /\ UNCHANGED <<written, earlierSettled>>

NativeReady == shapeValid /\ nativeMember = "matching"

CanWrite == previous = expected
            /\ (IF Contract9 THEN previous = "absent" \/ Fault = "ignore-genesis"
                             ELSE previous # "nine")
            /\ (bundle # 3 \/ (shapeValid /\ (nativeMember = "matching" \/ Fault = "ignore-native-evidence")))

Settle == /\ phase = "observed" /\ phase' = IF CanWrite THEN "written" ELSE "refused"
          /\ written' = IF ~CanWrite THEN previous
                         ELSE IF Contract9 /\ Fault # "wrong-head" THEN "nine" ELSE "eight"
          /\ earlierSettled' = (bundle = 3 /\ (NativeReady \/ Fault = "reconcile-before-qualification"))
          /\ UNCHANGED <<bundle, previous, expected, nativeMember, shapeValid>>

Done == phase \in {"written", "refused"} /\ UNCHANGED vars
Next == Observe \/ Settle \/ Done

Contract9RequiresGenesis == phase = "written" /\ Contract9 => previous = "absent" /\ expected = "absent"
Contract9RequiresOwnedEvidence == phase = "written" /\ bundle = 3 => nativeMember = "matching"
QualificationBeforeEarlierSettlement == earlierSettled => NativeReady
SelectorMatchesBundle == phase = "written" => written = (IF Contract9 THEN "nine" ELSE "eight")
Contract8CannotReplace9 == ~(phase = "written" /\ bundle = 1 /\ previous = "nine")
RefusalPreservesHead == phase = "refused" => written = previous
=============================================================================
