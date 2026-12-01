-------------------------- MODULE CoverageSelection --------------------------

CONSTANTS DropProducer, NarrowFull

Profiles == {"Coverage", "Full"}
RuleProducers == {"module", "research"}
Inventory == RuleProducers \cup {"unrelated"}
ExpectedRules == {"module-rule", "research-rule"}
ProducerRule(test) == IF test = "module" THEN "module-rule" ELSE "research-rule"

VARIABLES profile, phase, selected, observed, testsPassed, result
vars == <<profile, phase, selected, observed, testsPassed, result>>

Init ==
  /\ profile \in Profiles
  /\ phase = "Ready"
  /\ selected = {}
  /\ observed = {}
  /\ testsPassed = FALSE
  /\ result = "pending"

SelectTests ==
  /\ phase = "Ready"
  /\ selected' =
       IF profile = "Coverage"
       THEN IF DropProducer THEN RuleProducers \ {"research"} ELSE RuleProducers
       ELSE IF NarrowFull THEN RuleProducers ELSE Inventory
  /\ phase' = "Selected"
  /\ UNCHANGED <<profile, observed, testsPassed, result>>

RunTests ==
  /\ phase = "Selected"
  /\ observed' \in SUBSET ({ProducerRule(test) : test \in selected \cap RuleProducers}
                          \cup {"unexpected-rule"})
  /\ testsPassed' \in BOOLEAN
  /\ phase' = "Observed"
  /\ UNCHANGED <<profile, selected, result>>

Report ==
  /\ phase = "Observed"
  /\ result' = IF testsPassed /\ observed = ExpectedRules THEN "passed" ELSE "failed"
  /\ phase' = "Reported"
  /\ UNCHANGED <<profile, selected, observed, testsPassed>>

Done == phase = "Reported" /\ UNCHANGED vars
Next == SelectTests \/ RunTests \/ Report \/ Done

CoverageSelectsProducers ==
  (phase # "Ready" /\ profile = "Coverage") => selected = RuleProducers

FullRetainsInventory ==
  (phase # "Ready" /\ profile = "Full") => selected = Inventory

PassRequiresExactEvidence ==
  phase = "Reported" => ((result = "passed") = (testsPassed /\ observed = ExpectedRules))

=============================================================================
