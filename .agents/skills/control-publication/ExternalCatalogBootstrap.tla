---------------------- MODULE ExternalCatalogBootstrap ----------------------
EXTENDS Naturals
CONSTANT IgnorePinnedCatalog
VARIABLES lease, prefix, pinned, escaped, claims
vars == <<lease, prefix, pinned, escaped, claims>>

Init ==
  /\ lease = "free"
  /\ prefix = "empty"
  /\ pinned = TRUE
  /\ escaped = FALSE
  /\ claims = 0

AcquireOrdinary ==
  /\ lease = "free"
  /\ lease' = "ordinary"
  /\ UNCHANGED <<prefix, pinned, escaped, claims>>

AcquireBootstrap ==
  /\ lease = "free"
  /\ lease' = "bootstrap"
  /\ UNCHANGED <<prefix, pinned, escaped, claims>>

Release ==
  /\ lease # "free"
  /\ lease' = "free"
  /\ UNCHANGED <<prefix, pinned, escaped, claims>>

ReplaceCatalog ==
  /\ pinned
  /\ pinned' = FALSE
  /\ UNCHANGED <<lease, prefix, escaped, claims>>

OwnerHasPinnedCatalog == lease = "bootstrap" /\ (pinned \/ IgnorePinnedCatalog)

Reserve ==
  /\ OwnerHasPinnedCatalog
  /\ prefix = "empty"
  /\ prefix' = "reserved"
  /\ escaped' = (escaped \/ ~pinned)
  /\ UNCHANGED <<lease, pinned, claims>>

InterruptDuringClaim ==
  /\ OwnerHasPinnedCatalog
  /\ prefix = "reserved"
  /\ prefix' = "torn"
  /\ escaped' = (escaped \/ ~pinned)
  /\ lease' = "free"
  /\ UNCHANGED <<pinned, claims>>

Claim ==
  /\ OwnerHasPinnedCatalog
  /\ prefix \in {"reserved", "torn"}
  /\ prefix' = "claimed"
  /\ claims' = claims + 1
  /\ escaped' = (escaped \/ ~pinned)
  /\ UNCHANGED <<lease, pinned>>

Replay ==
  /\ lease = "bootstrap"
  /\ prefix = "claimed"
  /\ UNCHANGED vars

Next ==
  AcquireOrdinary \/ AcquireBootstrap \/ Release \/ ReplaceCatalog \/
  Reserve \/ InterruptDuringClaim \/ Claim \/ Replay

NoReplacementEffects == ~escaped
AtMostOneClaim == claims <= 1
ClaimMatchesPrefix == (claims = 1) <=> (prefix = "claimed")
=============================================================================
