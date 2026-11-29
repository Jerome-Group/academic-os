---- MODULE OperationsDispatch ----
CONSTANT IgnoreInvalidArguments
VARIABLES phase, request, invoked, result
state == <<phase, request, invoked, result>>

Init ==
  /\ phase = "Ready"
  /\ request = "None"
  /\ invoked = FALSE
  /\ result = "None"

Receive ==
  /\ phase = "Ready"
  /\ request' \in {"Malformed", "Notification", "Unknown", "InvalidArgs", "Valid"}
  /\ phase' = "Received"
  /\ UNCHANGED <<invoked, result>>

Admit ==
  /\ phase = "Received"
  /\ (request = "Valid" \/ (IgnoreInvalidArguments /\ request = "InvalidArgs"))
  /\ phase' = "Admitted"
  /\ UNCHANGED <<request, invoked, result>>

Refuse ==
  /\ phase = "Received"
  /\ request \in {"Malformed", "Unknown", "InvalidArgs"}
  /\ phase' = "Returned"
  /\ result' = "ProtocolError"
  /\ UNCHANGED <<request, invoked>>

Drop ==
  /\ phase = "Received"
  /\ request = "Notification"
  /\ phase' = "Returned"
  /\ result' = "NoResponse"
  /\ UNCHANGED <<request, invoked>>

Invoke ==
  /\ phase = "Admitted"
  /\ invoked' = TRUE
  /\ phase' = "Returned"
  /\ result' = "ToolResult"
  /\ UNCHANGED request

Done == phase = "Returned" /\ UNCHANGED state
Next == Receive \/ Admit \/ Refuse \/ Drop \/ Invoke \/ Done

InvocationRequiresValidRequest == invoked => request = "Valid"
ProtocolRefusalsHaveNoEffect == result \in {"ProtocolError", "NoResponse"} => ~invoked
ToolResultRequiresInvocation == result = "ToolResult" => invoked
====
