----------------------- MODULE GeneratedContract9Genesis -----------------------
CONSTANT Fault
VARIABLES phase, bundle, previous, expected, nativeMember, placements, shapeValid, earlierSettled, written
vars == <<phase, bundle, previous, expected, nativeMember, placements, shapeValid, earlierSettled, written>>
Heads == {"absent", "eight", "nine"}
Contract9 == bundle \in {2, 3, 4}

Init == /\ phase = "ready" /\ bundle = 1 /\ previous = "absent"
        /\ expected = "absent" /\ nativeMember = "missing" /\ placements = "none"
        /\ shapeValid = TRUE /\ earlierSettled = FALSE /\ written = "absent"

Observe == /\ phase = "ready" /\ phase' = "observed"
           /\ bundle' \in {1, 2, 3, 4} /\ previous' \in Heads /\ expected' \in Heads
           /\ nativeMember' \in (IF bundle' = 3 THEN {"missing", "matching", "different"} ELSE {"missing"})
           /\ placements' \in {"none", "matching", "different"}
           /\ shapeValid' \in (IF bundle' \in {3, 4} THEN BOOLEAN ELSE {TRUE})
           /\ UNCHANGED <<written, earlierSettled>>

PlacementReady == IF bundle = 4 THEN placements = "matching" ELSE placements = "none"
QualificationReady == shapeValid /\ PlacementReady /\ (bundle # 3 \/ nativeMember = "matching")
                      /\ (bundle # 4 \/ (previous = "absent" /\ expected = "absent"))

CanWrite == previous = expected
            /\ (IF Contract9 THEN previous = "absent" \/ Fault = "ignore-genesis"
                             ELSE previous # "nine")
            /\ shapeValid
            /\ (bundle # 3 \/ nativeMember = "matching" \/ Fault = "ignore-native-evidence")
            /\ (PlacementReady \/ (bundle = 4 /\ Fault = "ignore-named-placements")
                                \/ (bundle # 4 /\ Fault = "ignore-older-bundle-fence"))

Settle == /\ phase = "observed" /\ phase' = IF CanWrite THEN "written" ELSE "refused"
          /\ written' = IF ~CanWrite THEN previous
                         ELSE IF Contract9 /\ Fault # "wrong-head" THEN "nine" ELSE "eight"
          /\ earlierSettled' = (bundle \in {3, 4} /\ (QualificationReady \/ Fault = "reconcile-before-qualification"))
          /\ UNCHANGED <<bundle, previous, expected, nativeMember, placements, shapeValid>>

Done == phase \in {"written", "refused"} /\ UNCHANGED vars
Next == Observe \/ Settle \/ Done

Contract9RequiresGenesis == phase = "written" /\ Contract9 => previous = "absent" /\ expected = "absent"
Contract9RequiresOwnedEvidence == phase = "written" /\ bundle = 3 => nativeMember = "matching"
LatestBundleRequiresOwnedPlacements == phase = "written" /\ bundle = 4 => placements = "matching"
OlderBundlesRespectNamedPlacements == phase = "written" /\ bundle # 4 => placements = "none"
QualificationBeforeEarlierSettlement == earlierSettled => QualificationReady
SelectorMatchesBundle == phase = "written" => written = (IF Contract9 THEN "nine" ELSE "eight")
Contract8CannotReplace9 == ~(phase = "written" /\ bundle = 1 /\ previous = "nine")
RefusalPreservesHead == phase = "refused" => written = previous
=============================================================================
