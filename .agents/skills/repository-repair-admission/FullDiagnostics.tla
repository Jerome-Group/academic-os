--------------------------- MODULE FullDiagnostics ----------------------------
CONSTANT Fault
VARIABLES phase, outcome, receipt, attempts, complete, exposesRaw
vars == <<phase, outcome, receipt, attempts, complete, exposesRaw>>

Init == /\ phase = "ready" /\ outcome = "pending" /\ receipt = "none"
        /\ attempts = 0 /\ complete = FALSE /\ exposesRaw = FALSE

Run == /\ phase = "ready" /\ phase' = "observed" /\ attempts' = 1
       /\ \/ /\ outcome' = "passed" /\ receipt' = "none"
          \/ /\ outcome' = "failed"
             /\ receipt' \in {"matched", "missing", "truncated", "different"}
       /\ UNCHANGED <<complete, exposesRaw>>

Repeat == /\ phase = "observed" /\ outcome = "failed"
          /\ Fault = "repeat" /\ attempts = 1 /\ attempts' = 2
          /\ UNCHANGED <<phase, outcome, receipt, complete, exposesRaw>>

Settle == /\ phase = "observed" /\ phase' = "settled"
          /\ complete' = (outcome = "passed" \/ receipt = "matched"
                           \/ (Fault = "unbound" /\ receipt = "different"))
          /\ exposesRaw' = (Fault = "public" /\ receipt = "matched")
          /\ UNCHANGED <<outcome, receipt, attempts>>

Done == phase = "settled" /\ UNCHANGED vars
Next == Run \/ Repeat \/ Settle \/ Done

OneFullInvocation == attempts \in {0, 1}
FailureRequiresMatchingDiagnostics == ~complete \/ outcome = "passed" \/ receipt = "matched"
RawDiagnosticsStayPrivate == ~exposesRaw
================================================================================
