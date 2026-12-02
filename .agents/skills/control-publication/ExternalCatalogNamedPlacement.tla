-------------------- MODULE ExternalCatalogNamedPlacement --------------------
EXTENDS Naturals, Sequences
CONSTANTS IgnoreGroupOrder, IgnoreDonorBinding
VARIABLES held, request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect
vars == <<held, request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect>>

Init ==
  /\ held = FALSE /\ request = 0 /\ donor = "exact" /\ phase = "empty"
  /\ settled = <<>> /\ outOfOrderEffect = FALSE /\ wrongDonorEffect = FALSE

Acquire ==
  /\ ~held /\ held' = TRUE
  /\ UNCHANGED <<request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect>>

Release ==
  /\ held /\ held' = FALSE
  /\ UNCHANGED <<request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect>>

Start(group, member) ==
  /\ held /\ phase = "empty" /\ Len(settled) < 2
  /\ (group = Len(settled) + 1 \/ IgnoreGroupOrder)
  /\ (member = "exact" \/ IgnoreDonorBinding)
  /\ request' = group /\ donor' = member /\ phase' = "intent"
  /\ outOfOrderEffect' = (outOfOrderEffect \/ group # Len(settled) + 1)
  /\ wrongDonorEffect' = (wrongDonorEffect \/ member # "exact")
  /\ UNCHANGED <<held, settled>>

Advance(from, to) ==
  /\ held /\ phase = from /\ phase' = to
  /\ UNCHANGED <<held, request, donor, settled, outOfOrderEffect, wrongDonorEffect>>

Settle ==
  /\ held /\ phase = "promoted" /\ phase' = "empty"
  /\ settled' = Append(settled, request)
  /\ request' = 0 /\ donor' = "exact"
  /\ UNCHANGED <<held, outOfOrderEffect, wrongDonorEffect>>

Next == Acquire \/ Release \/
        (\E group \in 1..2, member \in {"exact", "changed"}: Start(group, member)) \/
        Advance("intent", "staged") \/ Advance("staged", "promoted") \/ Settle

NoOutOfOrderPlacementEffect == ~outOfOrderEffect
NoChangedDonorPlacementEffect == ~wrongDonorEffect
=============================================================================
