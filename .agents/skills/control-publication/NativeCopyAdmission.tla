--------------------- MODULE NativeCopyAdmission ---------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Broken, Attempts, Fixed, Pool
VARIABLES phase, attempt, held, fixedRemaining, optionalRemaining, retained,
          endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled

vars == <<phase, attempt, held, fixedRemaining, optionalRemaining, retained,
          endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

Init ==
  /\ phase = "preflight"
  /\ attempt = 1
  /\ held = TRUE
  /\ fixedRemaining = Fixed
  /\ optionalRemaining = Pool
  /\ retained = {}
  /\ endpoint = "none"
  /\ acceptedEndpoint = "none"
  /\ stagedParent = FALSE
  /\ finalParent = FALSE
  /\ receiptSettled = FALSE

CheckHeadroom(outcome) ==
  /\ held
  /\ phase = "preflight"
  /\ phase' = outcome
  /\ fixedRemaining' =
       IF Broken = "charge-refusal" /\ outcome = "capacity-refused"
         THEN fixedRemaining - 1
         ELSE fixedRemaining
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, endpoint,
                 acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

RecheckHeadroom ==
  /\ held
  /\ phase = "capacity-refused"
  /\ phase' = "preflight"
  /\ UNCHANGED <<attempt, held, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

Step(before, after) ==
  /\ held
  /\ phase = before
  /\ fixedRemaining > 0
  /\ phase' = after
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, endpoint,
                 acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

FreezeIntent ==
  /\ held
  /\ phase = "checked"
  /\ phase' = "intent-durable"
  /\ UNCHANGED <<attempt, held, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

ObserveUnsealedSource(outcome) ==
  /\ ~held
  /\ phase = "intent-durable"
  /\ phase' = outcome
  /\ UNCHANGED <<attempt, held, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

RecheckUnsealedSource ==
  /\ held
  /\ phase \in {"access-time-changed", "source-mismatch"}
  /\ phase' = IF phase = "access-time-changed" THEN "intent-durable" ELSE "source-rejected"
  /\ UNCHANGED <<attempt, held, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

Reserve ==
  /\ held
  /\ phase = "intent-durable" \/ (Broken = "ignore-source-digest" /\ phase = "source-mismatch")
  /\ fixedRemaining > 0
  /\ phase' = "stage"
  /\ endpoint' = "stage"
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, acceptedEndpoint,
                 stagedParent, finalParent, receiptSettled>>

SpendOptional ==
  /\ held
  /\ phase = "copied"
  /\ IF optionalRemaining > 0
        THEN /\ optionalRemaining' = optionalRemaining - 1
             /\ UNCHANGED fixedRemaining
        ELSE /\ Broken = "optional-suffix"
             /\ fixedRemaining > 0
             /\ fixedRemaining' = fixedRemaining - 1
             /\ UNCHANGED optionalRemaining
  /\ UNCHANGED <<phase, attempt, held, retained, endpoint, acceptedEndpoint,
                 stagedParent, finalParent, receiptSettled>>

Retain ==
  /\ held
  /\ phase \in {"stage", "source-sealed", "copied"}
  /\ fixedRemaining > 0
  /\ phase' = "retained"
  /\ retained' = retained \cup {attempt}
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, endpoint, acceptedEndpoint,
                 stagedParent, finalParent, receiptSettled>>

NextAttempt ==
  /\ held
  /\ phase = "retained"
  /\ attempt < Attempts
  /\ phase' = "preflight"
  /\ attempt' = attempt + 1
  /\ fixedRemaining' = Fixed
  /\ optionalRemaining' = IF Broken = "refill-pool" THEN Pool ELSE optionalRemaining
  /\ endpoint' = "none"
  /\ UNCHANGED <<held, retained, acceptedEndpoint, stagedParent, finalParent,
                 receiptSettled>>

Relocate ==
  /\ held
  /\ phase = "bridge-intent"
  /\ endpoint = "stage"
  /\ fixedRemaining > 0
  /\ phase' = "relocated"
  /\ endpoint' = "owned-final"
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, acceptedEndpoint,
                 stagedParent, finalParent, receiptSettled>>

ForeignReplacement ==
  /\ phase = "relocated"
  /\ ~held
  /\ endpoint = "owned-final"
  /\ endpoint' = "matching-foreign"
  /\ UNCHANGED <<phase, attempt, held, fixedRemaining, optionalRemaining,
                 retained, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

ObserveFinal ==
  /\ held
  /\ phase = "relocated"
  /\ endpoint = "owned-final" \/ Broken = "matching-foreign"
  /\ fixedRemaining > 0
  /\ phase' = "observed"
  /\ acceptedEndpoint' = endpoint
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, endpoint,
                 stagedParent, finalParent, receiptSettled>>

ParentBarrier(side) ==
  /\ held
  /\ phase \in {"observed", "one-parent"}
  /\ IF side = "stage"
        THEN /\ ~stagedParent
             /\ stagedParent' = TRUE
             /\ UNCHANGED finalParent
        ELSE /\ ~finalParent
             /\ finalParent' = TRUE
             /\ UNCHANGED stagedParent
  /\ fixedRemaining > 0
  /\ phase' = IF phase = "one-parent" THEN "both-parents" ELSE "one-parent"
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, endpoint,
                 acceptedEndpoint, receiptSettled>>

SettleReceipt ==
  /\ held
  /\ phase = "receipt-owned"
  /\ fixedRemaining > 0
  /\ phase' = "settled"
  /\ receiptSettled' = TRUE
  /\ fixedRemaining' = fixedRemaining - 1
  /\ UNCHANGED <<attempt, held, optionalRemaining, retained, endpoint,
                 acceptedEndpoint, stagedParent, finalParent>>

CheckFinalDestination ==
  /\ held
  /\ phase = "settled"
  /\ phase' = "destination-checked"
  /\ UNCHANGED <<attempt, held, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

Admit ==
  \/ Step("destination-checked", "admitted")
  \/ /\ Broken = "early-admission"
     /\ Step("observed", "admitted")
  \/ /\ Broken = "skip-final-readback"
     /\ Step("settled", "admitted")

ReleaseOwner ==
  /\ held
  /\ phase # "admitted"
  /\ held' = FALSE
  /\ phase' = IF phase = "destination-checked" THEN "settled" ELSE phase
  /\ UNCHANGED <<attempt, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

AcquireOwner ==
  /\ ~held
  /\ held' = TRUE
  /\ UNCHANGED <<phase, attempt, fixedRemaining, optionalRemaining, retained,
                 endpoint, acceptedEndpoint, stagedParent, finalParent, receiptSettled>>

Next ==
  \/ \E outcome \in {"checked", "capacity-refused"} : CheckHeadroom(outcome)
  \/ RecheckHeadroom
  \/ FreezeIntent
  \/ \E outcome \in {"access-time-changed", "source-mismatch"} : ObserveUnsealedSource(outcome)
  \/ RecheckUnsealedSource
  \/ Reserve
  \/ Step("stage", "source-sealed")
  \/ Step("source-sealed", "copied")
  \/ SpendOptional
  \/ Step("copied", "preserved")
  \/ Retain
  \/ NextAttempt
  \/ Step("preserved", "promotion-intent")
  \/ Step("promotion-intent", "bridge-intent")
  \/ Relocate
  \/ ForeignReplacement
  \/ ObserveFinal
  \/ \E side \in {"stage", "final"} : ParentBarrier(side)
  \/ Step("both-parents", "receipt-owned")
  \/ SettleReceipt
  \/ CheckFinalDestination
  \/ Admit
  \/ ReleaseOwner
  \/ AcquireOwner

Spec == Init /\ [][Next]_vars

LastAttemptRetained ==
  retained \subseteq 1..attempt /\ (attempt > 1 => attempt - 1 \in retained)

ExactPromotionEndpoint ==
  acceptedEndpoint \in {"none", "owned-final"}

AdmissionRequiresSettlement ==
  phase = "admitted" => stagedParent /\ finalParent /\ receiptSettled

AdmissionFollowsCurrentReadback ==
  [][(phase # "admitted" /\ phase' = "admitted") => phase = "destination-checked"]_vars

CapacityRefusalPreservesDurableWork ==
  [][(phase = "preflight" /\ phase' = "capacity-refused") =>
     UNCHANGED <<fixedRemaining, optionalRemaining, retained, endpoint,
                 acceptedEndpoint, stagedParent, finalParent, receiptSettled>>]_vars

SourceMismatchDoesNotStage ==
  [][phase = "source-mismatch" =>
     phase' # "stage" /\ UNCHANGED <<endpoint, fixedRemaining>>]_vars

FixedSuffixProtected ==
  fixedRemaining >= CASE phase \in {"checked", "intent-durable", "access-time-changed",
                                     "source-mismatch", "source-rejected"} -> 13
                       [] phase = "stage" -> 12
                       [] phase = "source-sealed" -> 11
                       [] phase = "copied" -> 10
                       [] phase = "preserved" -> 9
                       [] phase = "promotion-intent" -> 8
                       [] phase = "bridge-intent" -> 7
                       [] phase = "relocated" -> 6
                       [] phase = "observed" -> 5
                       [] phase = "one-parent" -> 4
                       [] phase = "both-parents" -> 3
                       [] phase = "receipt-owned" -> 2
                       [] phase = "settled" -> 1
                       [] phase = "destination-checked" -> 1
                       [] OTHER -> 0

OptionalPoolNotRefilled == [][optionalRemaining' <= optionalRemaining]_vars
=============================================================================
