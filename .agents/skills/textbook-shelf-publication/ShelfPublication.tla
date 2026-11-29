---- MODULE ShelfPublication ----
CONSTANT IgnoreCapturedOriginal
VARIABLES phase, canonical, retained, books, result

state == <<phase, canonical, retained, books, result>>

Init ==
  /\ phase = "Prepared"
  /\ canonical = "Original"
  /\ retained = "Proposal"
  /\ books = "Stable"
  /\ result = "Undecided"

SelectBookObservation ==
  /\ phase = "Prepared"
  /\ books' \in {"Stable", "Moved", "Unknown"}
  /\ phase' = "Intent"
  /\ UNCHANGED <<canonical, retained, result>>

Exchange ==
  /\ phase = "Intent"
  /\ books # "Unknown"
  /\ canonical' = "Proposal"
  /\ retained' = "Original"
  /\ phase' = "Exchanged"
  /\ UNCHANGED <<books, result>>

Stop ==
  /\ phase \in {"Intent", "Exchanged"}
  /\ phase' = "Inspect"
  /\ UNCHANGED <<canonical, retained, books, result>>

ChangeCapture ==
  /\ phase = "Exchanged"
  /\ retained' = "Changed"
  /\ phase' = "Inspect"
  /\ UNCHANGED <<canonical, books, result>>

Reconcile ==
  /\ phase = "Inspect"
  /\ result' = IF canonical = "Proposal" /\ books # "Unknown"
                    /\ (retained = "Original" \/ IgnoreCapturedOriginal)
                THEN "Applied"
                ELSE IF canonical = "Original" /\ retained = "Proposal"
                          /\ books = "Stable"
                     THEN "Unapplied"
                     ELSE "Partial"
  /\ phase' = "Reported"
  /\ UNCHANGED <<canonical, retained, books>>

Done == phase = "Reported" /\ UNCHANGED state
Next == SelectBookObservation \/ Exchange \/ Stop \/ ChangeCapture \/ Reconcile \/ Done

AppliedBindsObservedPair ==
  result = "Applied" => canonical = "Proposal" /\ retained = "Original" /\ books # "Unknown"

UnappliedBindsOriginal ==
  result = "Unapplied" => canonical = "Original" /\ retained = "Proposal" /\ books = "Stable"

Spec == Init /\ [][Next]_state
ReconciliationPreservesNames ==
  [][phase = "Inspect" => UNCHANGED <<canonical, retained>>]_state
====
