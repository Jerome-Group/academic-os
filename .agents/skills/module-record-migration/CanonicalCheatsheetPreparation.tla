----------------------- MODULE CanonicalCheatsheetPreparation -----------------------
CONSTANT IgnoreInputReadback
VARIABLES phase, change
vars == <<phase, change>>

Init == phase = "Start" /\ change = "none"

ValidateGeneration ==
  /\ phase = "Start"
  /\ phase' \in {"Validated", "Refused"}
  /\ UNCHANGED change

ScanSources ==
  /\ phase = "Validated"
  /\ phase' = "Scanned"
  /\ change' \in {"none", "authority", "manifest", "control", "materialized-input"}

ReadBack ==
  /\ phase = "Scanned"
  /\ phase' = IF change = "none" \/ (IgnoreInputReadback /\ change # "authority")
              THEN "Returned" ELSE "Refused"
  /\ UNCHANGED change

Done == phase \in {"Returned", "Refused"} /\ UNCHANGED vars

Next == ValidateGeneration \/ ScanSources \/ ReadBack \/ Done

PreparationBindsCurrentInputs == phase # "Returned" \/ change = "none"
====================================================================================
