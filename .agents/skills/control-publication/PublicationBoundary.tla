----------------------------- MODULE PublicationBoundary -----------------------------
CONSTANT IgnoreExpectedHead, SettleEarly

VARIABLES phase, expected, actions
vars == <<phase, expected, actions>>

Init == /\ phase = "Start" /\ expected = TRUE /\ actions = {}

Observe ==
  /\ phase = "Start"
  /\ expected' \in BOOLEAN
  /\ phase' = "Owned"
  /\ UNCHANGED actions

VerifyCandidate ==
  /\ phase = "Owned"
  /\ phase' = "CandidateVerified"
  /\ actions' = {"candidate"}
  /\ UNCHANGED expected

Refuse ==
  /\ phase = "CandidateVerified"
  /\ ~expected
  /\ phase' = "Refused"
  /\ UNCHANGED <<expected, actions>>

Select ==
  /\ phase = "CandidateVerified"
  /\ (expected \/ IgnoreExpectedHead)
  /\ phase' = "Selected"
  /\ actions' = actions \cup {"selected"}
  /\ UNCHANGED expected

ReadBack ==
  /\ phase = "Selected"
  /\ phase' = "Observed"
  /\ actions' = actions \cup {"readback"}
  /\ UNCHANGED expected

Retain ==
  /\ phase = "Observed"
  /\ phase' = "ReceiptRetained"
  /\ actions' = actions \cup {"receipt"}
  /\ UNCHANGED expected

Settle ==
  /\ phase = "ReceiptRetained" \/ (SettleEarly /\ phase = "Observed")
  /\ phase' = "Settled"
  /\ UNCHANGED <<expected, actions>>

Done == phase \in {"Settled", "Refused"} /\ UNCHANGED vars

Next == Observe \/ VerifyCandidate \/ Refuse \/ Select \/ ReadBack \/ Retain \/ Settle \/ Done
ExpectedHeadBeforeSelection == "selected" \notin actions \/ expected
SelectionHasVerifiedBytes == "selected" \notin actions \/ "candidate" \in actions
SettlementHasReadbackAndReceipt == phase # "Settled" \/ {"readback", "receipt"} \subseteq actions
=============================================================================
