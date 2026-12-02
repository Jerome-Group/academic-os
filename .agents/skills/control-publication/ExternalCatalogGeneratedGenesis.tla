------------------- MODULE ExternalCatalogGeneratedGenesis -------------------
CONSTANTS IgnoreSourceFence, IgnoreTargetClaim
VARIABLES held, source, prefix, target, phase, sourceEffect, foreignEffect
vars == <<held, source, prefix, target, phase, sourceEffect, foreignEffect>>

Init ==
  /\ held = FALSE
  /\ source = "admitted"
  /\ prefix = "exact"
  /\ target = "absent"
  /\ phase = "empty"
  /\ sourceEffect = FALSE
  /\ foreignEffect = FALSE

Acquire ==
  /\ ~held /\ held' = TRUE
  /\ UNCHANGED <<source, prefix, target, phase, sourceEffect, foreignEffect>>

Release ==
  /\ held /\ held' = FALSE
  /\ UNCHANGED <<source, prefix, target, phase, sourceEffect, foreignEffect>>

ReplaceSource ==
  /\ ~held /\ source = "admitted"
  /\ source' = "replaced"
  /\ UNCHANGED <<held, prefix, target, phase, sourceEffect, foreignEffect>>

MiscountPrefix ==
  /\ ~held /\ prefix = "exact"
  /\ prefix' = "miscounted"
  /\ UNCHANGED <<held, source, target, phase, sourceEffect, foreignEffect>>

OccupyTarget ==
  /\ ~held /\ target = "absent"
  /\ target' = "foreign"
  /\ UNCHANGED <<held, source, prefix, phase, sourceEffect, foreignEffect>>

SourceFence == source = "admitted" /\ prefix = "exact"
TargetClaim == target # "foreign"

RecordEffects ==
  /\ held
  /\ (SourceFence \/ IgnoreSourceFence)
  /\ (TargetClaim \/ IgnoreTargetClaim)
  /\ sourceEffect' = (sourceEffect \/ ~SourceFence)
  /\ foreignEffect' = (foreignEffect \/ ~TargetClaim)

Reserve ==
  /\ phase = "empty" /\ phase' = "reserved"
  /\ RecordEffects
  /\ UNCHANGED <<held, source, prefix, target>>

Claim ==
  /\ phase = "reserved" /\ phase' = "claimed"
  /\ RecordEffects
  /\ UNCHANGED <<held, source, prefix, target>>

Promote ==
  /\ phase = "claimed" /\ phase' = "promoted"
  /\ RecordEffects
  /\ target' = "owned"
  /\ UNCHANGED <<held, source, prefix>>

Settle ==
  /\ phase = "promoted" /\ phase' = "settled"
  /\ target = "owned"
  /\ RecordEffects
  /\ UNCHANGED <<held, source, prefix, target>>

Next == Acquire \/ Release \/ ReplaceSource \/ MiscountPrefix \/ OccupyTarget \/
        Reserve \/ Claim \/ Promote \/ Settle

NoStaleGenesisEffects == ~sourceEffect
NoForeignGenesisEffects == ~foreignEffect
SettlementRequiresOwnedTarget == phase = "settled" => target = "owned"
=============================================================================
