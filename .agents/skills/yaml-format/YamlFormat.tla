------------------------------ MODULE YamlFormat ------------------------------
CONSTANT WriteEarly

VARIABLES phase, later, firstChanged
vars == <<phase, later, firstChanged>>
LaterInputs == {"Valid", "Malformed", "ManagedDrift"}

Init ==
  /\ phase = "Ready"
  /\ later \in LaterInputs
  /\ firstChanged = FALSE

PlanFirstFile ==
  /\ phase = "Ready"
  /\ phase' = "PlannedFirst"
  /\ firstChanged' = WriteEarly
  /\ UNCHANGED later

ValidateRest ==
  /\ phase = "PlannedFirst"
  /\ phase' = IF later = "Valid" THEN "Validated" ELSE "Refused"
  /\ UNCHANGED <<later, firstChanged>>

ApplyBatch ==
  /\ phase = "Validated"
  /\ phase' = "Formatted"
  /\ firstChanged' = TRUE
  /\ UNCHANGED later

Done == phase \in {"Formatted", "Refused"} /\ UNCHANGED vars
Next == PlanFirstFile \/ ValidateRest \/ ApplyBatch \/ Done

WritesRequireValidation ==
  phase \in {"Validated", "Formatted"} \/ ~firstChanged

RefusalPreservesEarlierFile ==
  (phase # "Refused") \/ ~firstChanged

AcceptedBatchFormatsFirstFile ==
  phase # "Formatted" \/ (later = "Valid" /\ firstChanged)

=============================================================================
