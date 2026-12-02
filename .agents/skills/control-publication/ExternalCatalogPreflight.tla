---------------------- MODULE ExternalCatalogPreflight ----------------------
CONSTANT IgnoreCatalogIdentity
VARIABLES phase, trusted, pinnedCatalog, catalogWrites, grants
vars == <<phase, trusted, pinnedCatalog, catalogWrites, grants>>

Init ==
  /\ phase = "release"
  /\ trusted \in BOOLEAN
  /\ pinnedCatalog = TRUE
  /\ catalogWrites = 0
  /\ grants = {}

CheckReleaseAndBacking ==
  /\ phase = "release"
  /\ phase' = IF trusted THEN "native-catalog" ELSE "refused"
  /\ UNCHANGED <<trusted, pinnedCatalog, catalogWrites, grants>>

ReplaceWithEmptyCatalog ==
  /\ phase = "native-catalog"
  /\ pinnedCatalog
  /\ pinnedCatalog' = FALSE
  /\ UNCHANGED <<phase, trusted, catalogWrites, grants>>

CheckCatalogAndExclusions ==
  /\ phase = "native-catalog"
  /\ phase' = IF pinnedCatalog \/ IgnoreCatalogIdentity THEN "observed" ELSE "refused"
  /\ UNCHANGED <<trusted, pinnedCatalog, catalogWrites, grants>>

Done ==
  /\ phase \in {"observed", "refused"}
  /\ UNCHANGED vars

Next ==
  CheckReleaseAndBacking \/ ReplaceWithEmptyCatalog \/ CheckCatalogAndExclusions \/ Done

OnlyPinnedCatalogObserved == phase = "observed" => trusted /\ pinnedCatalog
MetadataOnly == catalogWrites = 0 /\ grants = {}
=============================================================================
