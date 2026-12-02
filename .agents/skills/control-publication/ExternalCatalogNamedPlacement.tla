-------------------- MODULE ExternalCatalogNamedPlacement --------------------
EXTENDS Naturals, Sequences
CONSTANTS IgnoreGroupOrder, IgnoreDonorBinding, IgnoreFinderBinding
VARIABLES held, request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect,
          finderCurrent, staleFinderEffect
vars == <<held, request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect,
          finderCurrent, staleFinderEffect>>

Init ==
  /\ held = FALSE /\ request = 0 /\ donor = "exact" /\ phase = "empty"
  /\ settled = <<>> /\ outOfOrderEffect = FALSE /\ wrongDonorEffect = FALSE
  /\ finderCurrent = TRUE /\ staleFinderEffect = FALSE

Acquire ==
  /\ ~held /\ held' = TRUE
  /\ UNCHANGED <<request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect,
                 finderCurrent, staleFinderEffect>>

Release ==
  /\ held /\ held' = FALSE
  /\ UNCHANGED <<request, donor, phase, settled, outOfOrderEffect, wrongDonorEffect,
                 finderCurrent, staleFinderEffect>>

Start(group, member) ==
  /\ held /\ phase = "empty" /\ Len(settled) < 2
  /\ (group = Len(settled) + 1 \/ IgnoreGroupOrder)
  /\ (member = "exact" \/ IgnoreDonorBinding)
  /\ request' = group /\ donor' = member /\ phase' = "intent"
  /\ outOfOrderEffect' = (outOfOrderEffect \/ group # Len(settled) + 1)
  /\ wrongDonorEffect' = (wrongDonorEffect \/ member # "exact")
  /\ UNCHANGED <<held, settled, finderCurrent, staleFinderEffect>>

Stage ==
  /\ held /\ phase = "intent" /\ phase' = "staged"
  /\ UNCHANGED <<held, request, donor, settled, outOfOrderEffect, wrongDonorEffect,
                 finderCurrent, staleFinderEffect>>

ChangeFinder ==
  /\ ~held /\ phase = "staged" /\ finderCurrent /\ finderCurrent' = FALSE
  /\ UNCHANGED <<held, request, donor, phase, settled, outOfOrderEffect,
                 wrongDonorEffect, staleFinderEffect>>

Promote ==
  /\ held /\ phase = "staged" /\ (finderCurrent \/ IgnoreFinderBinding)
  /\ phase' = "promoted" /\ staleFinderEffect' = (staleFinderEffect \/ ~finderCurrent)
  /\ UNCHANGED <<held, request, donor, settled, outOfOrderEffect, wrongDonorEffect,
                 finderCurrent>>

Settle ==
  /\ held /\ phase = "promoted" /\ phase' = "empty"
  /\ settled' = Append(settled, request)
  /\ request' = 0 /\ donor' = "exact"
  /\ UNCHANGED <<held, outOfOrderEffect, wrongDonorEffect, finderCurrent, staleFinderEffect>>

Next == Acquire \/ Release \/
        (\E group \in 1..2, member \in {"exact", "changed"}: Start(group, member)) \/
        Stage \/ ChangeFinder \/ Promote \/ Settle

NoOutOfOrderPlacementEffect == ~outOfOrderEffect
NoChangedDonorPlacementEffect == ~wrongDonorEffect
NoChangedFinderPromotion == ~staleFinderEffect
=============================================================================
