------------------------- MODULE EditionPlacement -------------------------
EXTENDS Naturals
CONSTANTS IgnoreRegister, SkipAssets, DropLocal, ChargeLost, IgnoreProfileEdit, PublishEarly
VARIABLES phase, plan, copy, map, lines, swap, edited, navigation, meter
vars == <<phase, plan, copy, map, lines, swap, edited, navigation, meter>>

Init == /\ phase \in {"Check", "CheckLesson", "Reader", "Profile"}
        /\ meter = [recorded |-> FALSE, calls |-> 0, cached |-> FALSE] /\ plan = 0
        /\ copy = "empty"
        /\ map = FALSE /\ lines = 0 /\ swap = "none" /\ edited = FALSE /\ navigation = "none"

ReadPlan == /\ phase = "Check"
            /\ phase' = CASE plan > 0 -> "Validate"
                           [] lines > 0 /\ ~IgnoreRegister -> "Done"
                           [] OTHER -> "Checkpoint"
            /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

Checkpoint == /\ phase = "Checkpoint" /\ lines < 2
              /\ plan' = lines + 1 /\ phase' = "Validate"
              /\ UNCHANGED <<copy, map, lines, swap, edited, navigation, meter>>

Validate == /\ phase = "Validate"
            /\ phase' = IF edited THEN "Held" ELSE "VerifyCopy"
            /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

VerifyCopy == /\ phase = "VerifyCopy"
              /\ \/ /\ copy = "foreign" /\ phase' = "Held" /\ UNCHANGED copy
                 \/ /\ copy = "empty" /\ phase' = "Held" /\ copy' = "foreign"
                 \/ /\ copy # "foreign" /\ phase' = "ConfirmTarget" /\ copy' = "matching"
              /\ UNCHANGED <<plan, map, lines, swap, edited, navigation, meter>>

ConfirmTarget == /\ phase = "ConfirmTarget" /\ phase' = "Map"
                 /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

StageMap == /\ phase = "Map" /\ ~map /\ swap = "none"
            /\ swap' = "mapPrepared"
            /\ UNCHANGED <<phase, plan, copy, map, lines, edited, navigation, meter>>

ExchangeMap == /\ phase = "Map" /\ swap = "mapPrepared" /\ ~map
               /\ map' = TRUE /\ swap' = "mapCaptured"
               /\ UNCHANGED <<phase, plan, copy, lines, edited, navigation, meter>>

VerifyMap == /\ phase = "Map" /\ map
             /\ phase' = "Register"
             /\ swap' = IF swap = "mapCaptured" THEN "none" ELSE swap
             /\ UNCHANGED <<plan, copy, map, lines, edited, navigation, meter>>

StageRegister == /\ phase = "Register" /\ lines < plan /\ swap = "none"
                 /\ swap' = "registerPrepared"
                 /\ UNCHANGED <<phase, plan, copy, map, lines, edited, navigation, meter>>

ExchangeRegister == /\ phase = "Register" /\ lines < plan /\ swap = "registerPrepared"
                    /\ lines' = plan /\ swap' = "registerCaptured"
                    /\ UNCHANGED <<phase, plan, copy, map, edited, navigation, meter>>

VerifyRegister == /\ phase = "Register" /\ lines = plan
                  /\ phase' = "ClearCheckpoint" /\ swap' = "none"
                  /\ UNCHANGED <<plan, copy, map, lines, edited, navigation, meter>>

ClearCheckpoint == /\ phase = "ClearCheckpoint" /\ plan' = 0 /\ phase' = "Done"
                   /\ UNCHANGED <<copy, map, lines, swap, edited, navigation, meter>>

LessonPhases == {"CheckLesson", "CheckAssets", "SaveLesson", "LessonReady", "LessonHeld", "Indexed", "LocalOnly"}

CheckLesson == /\ phase = "CheckLesson"
               /\ phase' \in {"CheckAssets", "LessonHeld"}
               /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

CheckAssets == /\ phase = "CheckAssets"
               /\ phase' \in {"SaveLesson", "LessonHeld"}
               /\ copy' = IF phase' = "SaveLesson" /\ ~SkipAssets THEN "matching" ELSE copy
               /\ UNCHANGED <<plan, map, lines, swap, edited, navigation, meter>>

SaveLesson == /\ phase = "SaveLesson" /\ phase' = "LessonReady"
              /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

PublishIndex == /\ phase = "LessonReady" /\ phase' = "Indexed"
                /\ navigation' = "media"
                /\ UNCHANGED <<plan, copy, map, lines, swap, edited, meter>>

MissingRecording == /\ phase \in {"Indexed", "LocalOnly"} /\ phase' = "LocalOnly"
                    /\ navigation' = IF DropLocal THEN "none" ELSE "local"
                    /\ UNCHANGED <<plan, copy, map, lines, swap, edited, meter>>

RecheckLesson == /\ phase \in LessonPhases \ {"CheckLesson"}
                 /\ phase' = "CheckLesson"
                 /\ copy' \in {"empty", copy}
                 /\ UNCHANGED <<plan, map, lines, swap, edited, navigation, meter>>

ReaderPhases == {"Reader", "Reserved", "Read", "Admitted", "Deferred"}

Admit == /\ phase = "Reader"
         /\ phase' = IF meter.cached THEN "Admitted" ELSE "Reserved"
         /\ meter' = [meter EXCEPT !.recorded = TRUE]
         /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation>>

CallReader == /\ phase = "Reserved"
              /\ meter' = [meter EXCEPT !.calls = IF @ = 0 THEN 1 ELSE 2]
              /\ phase' = "Read"
              /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation>>

ReaderFailed == /\ phase = "Read" /\ phase' = "Deferred"
                /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

SaveAnswer == /\ phase = "Read"
              /\ meter' = [meter EXCEPT !.cached = TRUE] /\ phase' = "Admitted"
              /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation>>

RetryReader == /\ phase \in ReaderPhases \ {"Reader"}
               /\ phase' = "Reader"
               /\ meter' = [meter EXCEPT !.recorded = ~ChargeLost]
               /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation>>

ReaderAttemptRecorded == /\ (meter.calls > 0 => meter.recorded)
                         /\ (phase = "Admitted" => meter.cached)
                         /\ (phase = "Reserved" => ~meter.cached)

ProfilePhases == {"Profile","ProfilePlan","PersonalEdit","ProfileWritten","ProfileHeld"}

InspectFacts == /\ phase = "Profile"
                /\ phase' \in {"ProfilePlan", "ProfileHeld"}
                /\ plan' = IF phase' = "ProfilePlan" THEN 1 ELSE 0
                /\ UNCHANGED <<copy,map,lines,swap,edited,navigation,meter>>

InterruptProfile == /\ phase = "ProfilePlan" /\ phase' = "PersonalEdit"
                    /\ copy' = "foreign"
                    /\ UNCHANGED <<plan,map,lines,swap,edited,navigation,meter>>

ApplyProfile == /\ phase \in {"ProfilePlan","PersonalEdit"}
                /\ phase' = IF copy = "foreign" /\ ~IgnoreProfileEdit THEN "ProfileHeld" ELSE "ProfileWritten"
                /\ lines' = lines
                /\ map' = (phase' = "ProfileWritten")
                /\ UNCHANGED <<plan,copy,swap,edited,navigation,meter>>

ResumeProfile == /\ phase \in {"ProfileWritten","ProfileHeld","ProfilePlan"}
                 /\ phase' = IF phase = "ProfileWritten" THEN phase ELSE "Profile"
                 /\ copy' = "empty"
                 /\ UNCHANGED <<plan,map,lines,swap,edited,navigation,meter>>

PreserveProfile == phase = "ProfileWritten" => plan = 1 /\ map /\ copy # "foreign"

Restart == /\ phase \notin ProfilePhases /\ phase \notin ReaderPhases /\ phase \notin LessonPhases /\ phase # "Check" /\ phase' = "Check"
           /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

EditMap == /\ phase = "Check" /\ plan > lines /\ map /\ ~edited
           /\ edited' = TRUE /\ UNCHANGED <<phase, plan, copy, map, lines, swap, navigation, meter>>

RestoreMap == /\ phase = "Held" /\ edited
               /\ edited' = FALSE /\ phase' = "Check"
               /\ UNCHANGED <<plan, copy, map, lines, swap, navigation, meter>>

ReleaseFeed == /\ (phase = "Done" \/ (PublishEarly /\ phase = "Register"))
               /\ phase' = "Released"
               /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

ReadReturn == /\ phase = "Released"
              /\ phase' \in {"AwaitingReview", "LinkReview"}
              /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

VerifyReturn == /\ phase = "LinkReview"
                /\ phase' \in {"AwaitingReview", "FiledReview"}
                /\ UNCHANGED <<plan, copy, map, lines, swap, edited, navigation, meter>>

RegisteredBeforeReview ==
  phase \in {"Released", "AwaitingReview", "LinkReview", "FiledReview"} =>
  (copy = "matching" /\ map /\ lines = 1 /\ plan = 0 /\ swap = "none" /\ ~edited)

Done == /\ phase = "Done" /\ UNCHANGED vars

Next == ReleaseFeed \/ ReadReturn \/ VerifyReturn
        \/ InspectFacts \/ InterruptProfile \/ ApplyProfile \/ ResumeProfile
        \/ Admit \/ CallReader \/ ReaderFailed \/ SaveAnswer \/ RetryReader \/ ReadPlan \/ Checkpoint \/ Validate \/ VerifyCopy \/ ConfirmTarget
        \/ StageMap \/ ExchangeMap \/ VerifyMap
        \/ StageRegister \/ ExchangeRegister \/ VerifyRegister \/ ClearCheckpoint
        \/ Restart \/ EditMap \/ RestoreMap \/ Done
        \/ CheckLesson \/ CheckAssets \/ SaveLesson \/ RecheckLesson
        \/ PublishIndex \/ MissingRecording

LessonHasAttachments == phase \in {"LessonReady", "Indexed"} => copy = "matching"

SavedLessonReachable == /\ (phase = "LocalOnly" => navigation = "local")
                        /\ (phase = "Indexed" => navigation = "media")

OneDecisionPerEdition == /\ lines <= 1
                         /\ (lines > 0 => copy = "matching" /\ map)
                         /\ (phase = "Done" => lines = 1 /\ plan = 0 /\ swap = "none")
                         /\ (edited => plan > lines /\ map)
=============================================================================
