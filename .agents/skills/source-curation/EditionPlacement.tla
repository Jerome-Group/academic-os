------------------------- MODULE EditionPlacement -------------------------
EXTENDS Naturals
CONSTANTS IgnoreRegister, SkipAssets
VARIABLES phase, plan, copy, map, lines, swap, edited
vars == <<phase, plan, copy, map, lines, swap, edited>>

Init == /\ phase \in {"Check", "CheckLesson"} /\ plan = 0
        /\ copy = "empty"
        /\ map = FALSE /\ lines = 0 /\ swap = "none" /\ edited = FALSE

ReadPlan == /\ phase = "Check"
            /\ phase' = CASE plan > 0 -> "Validate"
                           [] lines > 0 /\ ~IgnoreRegister -> "Done"
                           [] OTHER -> "Checkpoint"
            /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

Checkpoint == /\ phase = "Checkpoint" /\ lines < 2
              /\ plan' = lines + 1 /\ phase' = "Validate"
              /\ UNCHANGED <<copy, map, lines, swap, edited>>

Validate == /\ phase = "Validate"
            /\ phase' = IF edited THEN "Held" ELSE "VerifyCopy"
            /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

VerifyCopy == /\ phase = "VerifyCopy"
              /\ \/ /\ copy = "foreign" /\ phase' = "Held" /\ UNCHANGED copy
                 \/ /\ copy = "empty" /\ phase' = "Held" /\ copy' = "foreign"
                 \/ /\ copy # "foreign" /\ phase' = "ConfirmTarget" /\ copy' = "matching"
              /\ UNCHANGED <<plan, map, lines, swap, edited>>

ConfirmTarget == /\ phase = "ConfirmTarget" /\ phase' = "Map"
                 /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

StageMap == /\ phase = "Map" /\ ~map /\ swap = "none"
            /\ swap' = "mapPrepared"
            /\ UNCHANGED <<phase, plan, copy, map, lines, edited>>

ExchangeMap == /\ phase = "Map" /\ swap = "mapPrepared" /\ ~map
               /\ map' = TRUE /\ swap' = "mapCaptured"
               /\ UNCHANGED <<phase, plan, copy, lines, edited>>

VerifyMap == /\ phase = "Map" /\ map
             /\ phase' = "Register"
             /\ swap' = IF swap = "mapCaptured" THEN "none" ELSE swap
             /\ UNCHANGED <<plan, copy, map, lines, edited>>

StageRegister == /\ phase = "Register" /\ lines < plan /\ swap = "none"
                 /\ swap' = "registerPrepared"
                 /\ UNCHANGED <<phase, plan, copy, map, lines, edited>>

ExchangeRegister == /\ phase = "Register" /\ lines < plan /\ swap = "registerPrepared"
                    /\ lines' = plan /\ swap' = "registerCaptured"
                    /\ UNCHANGED <<phase, plan, copy, map, edited>>

VerifyRegister == /\ phase = "Register" /\ lines = plan
                  /\ phase' = "ClearCheckpoint" /\ swap' = "none"
                  /\ UNCHANGED <<plan, copy, map, lines, edited>>

ClearCheckpoint == /\ phase = "ClearCheckpoint" /\ plan' = 0 /\ phase' = "Done"
                   /\ UNCHANGED <<copy, map, lines, swap, edited>>

LessonPhases == {"CheckLesson", "CheckAssets", "SaveLesson", "LessonReady", "LessonHeld"}

CheckLesson == /\ phase = "CheckLesson"
               /\ phase' \in {"CheckAssets", "LessonHeld"}
               /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

CheckAssets == /\ phase = "CheckAssets"
               /\ phase' \in {"SaveLesson", "LessonHeld"}
               /\ copy' = IF phase' = "SaveLesson" /\ ~SkipAssets THEN "matching" ELSE copy
               /\ UNCHANGED <<plan, map, lines, swap, edited>>

SaveLesson == /\ phase = "SaveLesson" /\ phase' = "LessonReady"
              /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

RecheckLesson == /\ phase \in LessonPhases \ {"CheckLesson"}
                 /\ phase' = "CheckLesson"
                 /\ copy' \in {"empty", copy}
                 /\ UNCHANGED <<plan, map, lines, swap, edited>>

Restart == /\ phase \notin LessonPhases /\ phase # "Check" /\ phase' = "Check"
           /\ UNCHANGED <<plan, copy, map, lines, swap, edited>>

EditMap == /\ phase = "Check" /\ plan > lines /\ map /\ ~edited
           /\ edited' = TRUE /\ UNCHANGED <<phase, plan, copy, map, lines, swap>>

RestoreMap == /\ phase = "Held" /\ edited
               /\ edited' = FALSE /\ phase' = "Check"
               /\ UNCHANGED <<plan, copy, map, lines, swap>>

Done == /\ phase = "Done" /\ UNCHANGED vars

Next == ReadPlan \/ Checkpoint \/ Validate \/ VerifyCopy \/ ConfirmTarget
        \/ StageMap \/ ExchangeMap \/ VerifyMap
        \/ StageRegister \/ ExchangeRegister \/ VerifyRegister \/ ClearCheckpoint
        \/ Restart \/ EditMap \/ RestoreMap \/ Done
        \/ CheckLesson \/ CheckAssets \/ SaveLesson \/ RecheckLesson

LessonHasAttachments == phase = "LessonReady" => copy = "matching"

OneDecisionPerEdition == /\ lines <= 1
                         /\ (lines > 0 => copy = "matching" /\ map)
                         /\ (phase = "Done" => lines = 1 /\ plan = 0 /\ swap = "none")
                         /\ (edited => plan > lines /\ map)
=============================================================================
