----------------------- MODULE NativeReceiptSlot -----------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Slots, Broken
VARIABLES phase, slot, residue, claim, final, observed, settled, held

vars == <<phase, slot, residue, claim, final, observed, settled, held>>

Init ==
  /\ phase = "reserved"
  /\ slot = 1
  /\ residue = {}
  /\ claim = 0
  /\ final = 0
  /\ observed = 0
  /\ settled = FALSE
  /\ held = TRUE

Create ==
  /\ held /\ phase = "reserved"
  /\ slot \notin residue \/ Broken = "reuse-unclaimed"
  /\ phase' = "created"
  /\ UNCHANGED <<slot, residue, claim, final, observed, settled, held>>

LoseUnclaimed ==
  /\ held /\ phase = "created"
  /\ phase' = "retained"
  /\ held' = FALSE
  /\ residue' = residue \cup {slot}
  /\ UNCHANGED <<slot, claim, final, observed, settled>>

ChooseNext ==
  /\ ~held /\ phase = "retained" /\ slot < Slots
  /\ phase' = "reserved"
  /\ held' = TRUE
  /\ slot' = IF Broken = "reuse-unclaimed" THEN slot ELSE slot + 1
  /\ UNCHANGED <<residue, claim, final, observed, settled>>

Claim ==
  /\ held /\ phase = "created"
  /\ phase' = "claimed"
  /\ claim' = slot
  /\ UNCHANGED <<slot, residue, final, observed, settled, held>>

Move ==
  /\ held /\ phase = "claimed"
  /\ phase' = "moved"
  /\ final' = claim
  /\ UNCHANGED <<slot, residue, claim, observed, settled, held>>

LoseObservation ==
  /\ held /\ phase = "moved"
  /\ phase' = "unobserved"
  /\ held' = FALSE
  /\ UNCHANGED <<slot, residue, claim, final, observed, settled>>

ReplaceWithMatchingBytes ==
  /\ ~held /\ phase = "unobserved" /\ final = claim
  /\ final' = Slots + 1
  /\ UNCHANGED <<phase, slot, residue, claim, observed, settled, held>>

Readback ==
  /\ phase \in {"moved", "unobserved"}
  /\ held' = TRUE
  /\ IF final = claim \/ Broken = "match-foreign"
        THEN /\ phase' = "observed"
             /\ observed' = final
        ELSE /\ phase' = "refused"
             /\ UNCHANGED observed
  /\ UNCHANGED <<slot, residue, claim, final, settled>>

Settle ==
  /\ held /\ phase = "observed"
  /\ phase' = "settled"
  /\ settled' = TRUE
  /\ UNCHANGED <<slot, residue, claim, final, observed, held>>

Admit ==
  /\ held
  /\ phase = "settled" \/ (phase = "moved" /\ Broken = "admit-early")
  /\ phase' = "admitted"
  /\ UNCHANGED <<slot, residue, claim, final, observed, settled, held>>

Next ==
  \/ Create \/ LoseUnclaimed \/ ChooseNext \/ Claim \/ Move
  \/ LoseObservation \/ ReplaceWithMatchingBytes \/ Readback \/ Settle \/ Admit

Spec == Init /\ [][Next]_vars

UnclaimedIsRetained == claim \notin residue
ObservationHasExactIdentity == observed = 0 \/ observed = claim
AdmissionHasSettledReceipt == phase = "admitted" => settled /\ observed = claim /\ claim # 0
=============================================================================
