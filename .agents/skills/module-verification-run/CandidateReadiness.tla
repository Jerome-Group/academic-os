-------------------------- MODULE CandidateReadiness --------------------------
CONSTANTS BypassRun, BypassCoverage, BypassEvaluation, BypassReviews, BypassStrength
VARIABLES run, coverage, evaluation, reviews, strength, phase

vars == <<run, coverage, evaluation, reviews, strength, phase>>

Init ==
  /\ run \in {"current-exact", "different"}
  /\ coverage \in {"complete", "incomplete"}
  /\ evaluation \in {"accepted-exact", "unavailable"}
  /\ reviews \in {"separately-accepted", "unavailable"}
  /\ strength \in {"satisfied", "unmet"}
  /\ phase = "inspect"

Complete ==
  /\ run = "current-exact"
  /\ coverage = "complete"
  /\ evaluation = "accepted-exact"
  /\ reviews = "separately-accepted"
  /\ strength = "satisfied"

Report ==
  /\ phase = "inspect"
  /\ phase' =
    IF /\ (BypassRun \/ run = "current-exact")
       /\ (BypassCoverage \/ coverage = "complete")
       /\ (BypassEvaluation \/ evaluation = "accepted-exact")
       /\ (BypassReviews \/ reviews = "separately-accepted")
       /\ (BypassStrength \/ strength = "satisfied")
    THEN "ready"
    ELSE "unmet"
  /\ UNCHANGED <<run, coverage, evaluation, reviews, strength>>

Done == /\ phase # "inspect"
        /\ UNCHANGED vars

Next == Report \/ Done
Spec == Init /\ [][Next]_vars

ReadyExactRun == phase = "ready" => run = "current-exact"
ReadyCompleteCoverage == phase = "ready" => coverage = "complete"
ReadyExactEvaluation == phase = "ready" => evaluation = "accepted-exact"
ReadySeparateReviews == phase = "ready" => reviews = "separately-accepted"
ReadyRequiredStrength == phase = "ready" => strength = "satisfied"
CompleteReportsReady == (phase # "inspect" /\ Complete) => phase = "ready"
=============================================================================
