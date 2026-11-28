-------------------------- MODULE CapabilityLookup --------------------------
CONSTANT AllowPrefix

Catalog == {"controls inspect-candidate", "controls publish-generation",
            "module_activity_prepare"}
Full == "full catalog"
Queries == Catalog \cup {Full, "controls", "", "unknown"}

VARIABLES phase, query, rows
vars == <<phase, query, rows>>

Init == /\ phase = "Starting" /\ query = Full /\ rows = {}

ReadRequest ==
  /\ phase = "Starting"
  /\ query' \in Queries
  /\ phase' = "Requested"
  /\ UNCHANGED rows

Selected ==
  CASE query = Full -> Catalog
    [] query \in Catalog -> {query}
    [] query = "controls" /\ AllowPrefix -> Catalog \ {"module_activity_prepare"}
    [] OTHER -> {}

ResolveLookup ==
  /\ phase = "Requested"
  /\ rows' = Selected
  /\ phase' = IF Selected = {} THEN "Refused" ELSE "Indexed"
  /\ UNCHANGED query

Done == phase \in {"Indexed", "Refused"} /\ UNCHANGED vars
Next == ReadRequest \/ ResolveLookup \/ Done

FullPreserved == phase # "Indexed" \/ query # Full \/ rows = Catalog

ExactActionOnly ==
  phase # "Indexed" \/ query = Full \/ rows = {query}

KnownResolves ==
  phase # "Refused" \/ query \notin (Catalog \cup {Full})

UnknownRefuses ==
  phase \notin {"Indexed", "Refused"} \/ query \in Catalog \cup {Full}
    \/ (phase = "Refused" /\ rows = {})

=============================================================================
